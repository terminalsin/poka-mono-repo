import os
import json
import time
from google import genai
from google.genai import types
from pydantic import BaseModel
from huggingface_hub import InferenceClient
from typing import Dict, Any


# Initialize clients
# For self-hosted inference servers (TGI, vLLM, etc.)
hf_client = InferenceClient(model="http://18.246.255.122:8080")
gemini_client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))


# Define the structured output schema using Pydantic
class PokerDecision(BaseModel):
    action: str  # call, raise, check, fold
    amount: int | None  # amount to raise, None for other actions
    reasoning: str  # explanation of the decision
    confidence: str  # high, medium, low


async def get_poker_decision(context: Dict[str, Any]) -> Dict[str, Any]:
    """
    Get poker decision by:
    1. Query HuggingFace fine-tuned model for context analysis
    2. Pass result to Gemini for structured decision
    """

    # Step 1: Query HuggingFace model for poker context analysis
    # Prepare prompt for HuggingFace model
    player_cards = format_cards(context.get("cards_parsed"))
    community_cards = format_cards(context.get("community_cards_parsed"))
    phase = context.get("phase", "unknown")

    hf_prompt = f"""
Poker Game Analysis:
- Your Stack: ${context["user_stack"]}
- Current Pot: ${context["current_pot"]}
- Buy-in: ${context["buy_in"]}
- Number of Players: {context["num_players"]}
- Game Phase: {phase}
- Your Cards: {player_cards}
- Community Cards: {community_cards}
- Recent Actions: {format_actions(context["actions_history"])}

Analyze the situation and provide strategic insights.
"""

    try:
        # Call HuggingFace inference using chat completions API
        # Most modern inference servers (TGI, vLLM) support OpenAI-compatible endpoints
        response = hf_client.chat.completions.create(
            model="/home/ubuntu/environment/ml/qwen/compiled_model",  # Required parameter, but value doesn't matter for self-hosted endpoints
            messages=[{"role": "user", "content": hf_prompt}],
            max_tokens=200,
            temperature=0.7,
        )
        hf_response = response.choices[0].message.content
        print("HF model response", hf_response)
    except Exception as e:
        print("HF model failed", e)
        # Fallback if HF model fails
        hf_response = f"Context analysis: Pot odds and stack considerations with {context['num_players']} players."

    # Step 2: Pass HF response to Gemini for structured decision
    gemini_prompt = f"""
You are a professional poker advisor. Based on the following game state and analysis, provide a clear, actionable decision.

Game State:
- Player Stack: ${context["user_stack"]}
- Current Pot: ${context["current_pot"]}
- Buy-in: ${context["buy_in"]}
- Players: {context["num_players"]}
- Game Phase: {phase}
- Your Cards: {player_cards}
- Community Cards: {community_cards}
- Recent Actions: {format_actions(context["actions_history"])}

Strategic Analysis:
{hf_response}

Provide your recommendation for the best poker action to take. You must provide an output.
"""

    # Call Gemini via Google GenAI SDK with structured output
    # Retry until we get a valid decision
    max_retries = 10
    retry_delay = 1  # seconds

    for attempt in range(max_retries):
        try:
            print(f"Gemini API attempt {attempt + 1}/{max_retries}")

            response = gemini_client.models.generate_content(
                model="gemini-2.5-flash",
                contents=gemini_prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema={
                        "type": "object",
                        "properties": {
                            "action": {"type": "string"},
                            "amount": {"type": "number"},
                            "reasoning": {"type": "string"},
                            "confidence": {"type": "string"},
                        },
                        "required": ["action", "reasoning", "confidence"],
                    },
                ),
            )

            # Parse the JSON response
            decision_json = response.text or "{}"
            decision = json.loads(decision_json)

            # Validate that we got a proper decision
            if decision.get("action") and decision.get("reasoning"):
                print(f"Successfully got decision on attempt {attempt + 1}")
                return decision
            else:
                print(
                    f"Invalid decision structure on attempt {attempt + 1}, retrying..."
                )
                raise ValueError("Decision missing required fields")

        except Exception as e:
            print(f"Gemini API attempt {attempt + 1} failed: {str(e)}")

            # If this is not the last attempt, wait before retrying
            if attempt < max_retries - 1:
                time.sleep(retry_delay)
                # Exponential backoff
                retry_delay = min(retry_delay * 2, 30)  # Cap at 30 seconds
            else:
                # Last attempt failed, return fallback
                print("All Gemini retry attempts exhausted, using fallback")
                return {
                    "action": "check",
                    "amount": None,
                    "reasoning": f"Unable to get AI decision after {max_retries} attempts. Recommend checking to stay in the hand.",
                    "confidence": "low",
                }

    # This should never be reached, but added for type safety
    return {
        "action": "check",
        "amount": None,
        "reasoning": "Unexpected error in decision process. Defaulting to check.",
        "confidence": "low",
    }


def format_actions(actions_history: list) -> str:
    """Format actions history for readability"""
    if not actions_history:
        return "No actions yet"

    # Get last 5 actions
    recent = actions_history[-5:]
    formatted = []
    for action in recent:
        player = f"Player {action['player_index']}"
        act = action["action"]
        if action.get("amount"):
            formatted.append(f"{player} raised ${action['amount']}")
        else:
            formatted.append(f"{player} {act}")

    return ", ".join(formatted)


def format_cards(parsed_cards: Dict[str, Any] | None) -> str:
    """Format parsed cards for AI context"""
    if not parsed_cards or not parsed_cards.get("cards"):
        return "No cards available"

    cards = parsed_cards.get("cards", [])
    formatted_cards = []
    for card in cards:
        rank = card.get("rank", "?")
        suit = card.get("suit", "?")
        formatted_cards.append(f"{rank} of {suit}")

    return ", ".join(formatted_cards)
