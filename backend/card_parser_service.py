import os
import base64
import json
from typing import List, Dict, Any
from google import genai
from google.genai import types
from pydantic import BaseModel


class Card(BaseModel):
    """Represents a single playing card"""

    rank: str  # 2-10, J, Q, K, A
    suit: str  # hearts, diamonds, clubs, spades


class ParsedCards(BaseModel):
    """Structured output for parsed cards"""

    cards: List[Card]
    confidence: str  # high, medium, low
    notes: str  # any additional observations


class CardParserService:
    """
    Service responsible for parsing playing cards from images using Gemini Vision API.
    Follows single responsibility principle - only handles card image parsing.
    """

    def __init__(self, api_key: str | None = None):
        """
        Initialize the card parser service.

        Args:
            api_key: Gemini API key. If None, reads from GEMINI_API_KEY env var.
        """
        self.api_key = api_key or os.getenv("GEMINI_API_KEY")
        if not self.api_key:
            raise ValueError("GEMINI_API_KEY must be provided or set in environment")

        self.client = genai.Client(api_key=self.api_key)

    async def parse_cards_from_base64(self, base64_image: str) -> Dict[str, Any]:
        """
        Parse playing cards from a base64-encoded image.

        Args:
            base64_image: Base64-encoded image string

        Returns:
            Dictionary containing parsed card data with structure:
            {
                "cards": [{"rank": "A", "suit": "hearts"}, ...],
                "confidence": "high",
                "notes": "Clear image, all cards visible"
            }
        """
        return await self._parse_cards_internal(base64_image, is_base64=True)

    async def parse_cards_from_bytes(self, image_bytes: bytes) -> Dict[str, Any]:
        """
        Parse playing cards from raw image bytes.

        Args:
            image_bytes: Raw image data as bytes

        Returns:
            Dictionary containing parsed card data
        """
        base64_image = base64.b64encode(image_bytes).decode("utf-8")
        return await self._parse_cards_internal(base64_image, is_base64=True)

    async def _parse_cards_internal(
        self, image_data: str, is_base64: bool = True
    ) -> Dict[str, Any]:
        """
        Internal method to parse cards using Gemini Vision API.

        Args:
            image_data: Base64-encoded image
            is_base64: Whether the image_data is base64 encoded

        Returns:
            Parsed card data dictionary
        """
        prompt = """
Analyze this image of playing cards and identify each card.

For each card, provide:
- Rank: The card value (2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K, A)
- Suit: The card suit (hearts, diamonds, clubs, spades)

Also provide:
- Confidence: Your confidence level in the parsing (high, medium, low)
- Notes: Any observations about the image quality or card visibility

Return all cards visible in the image. If you see multiple cards, list them all.
If you cannot clearly identify a card, note it in the confidence and notes fields.
"""

        try:
            # Decode base64 to bytes for Gemini SDK
            image_bytes = base64.b64decode(image_data)

            # Create content parts using the correct Gemini SDK method
            # Use inline_data to pass image bytes directly
            image_part = types.Part(
                inline_data=types.Blob(mime_type="image/jpeg", data=image_bytes)
            )

            text_part = types.Part(text=prompt)

            # Call Gemini with properly formatted parts
            response = self.client.models.generate_content(
                model="gemini-2.5-flash",
                contents=[image_part, text_part],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=ParsedCards,
                    temperature=0.1,  # Low temperature for accuracy
                    max_output_tokens=500,
                ),
            )

            # Parse the JSON response
            result_text = response.text or "{}"
            parsed_data = json.loads(result_text)

            return parsed_data

        except Exception as e:
            # Return error state with context
            return {
                "cards": [],
                "confidence": "low",
                "notes": f"Failed to parse cards: {str(e)}",
            }

    def validate_poker_hand(self, parsed_data: Dict[str, Any]) -> bool:
        """
        Validate that parsed data represents a valid poker hand (2 cards).

        Args:
            parsed_data: Parsed card data from parse_cards_* methods

        Returns:
            True if valid poker hand, False otherwise
        """
        cards = parsed_data.get("cards", [])
        return len(cards) == 2

    def format_cards_display(self, parsed_data: Dict[str, Any]) -> str:
        """
        Format parsed cards for human-readable display.

        Args:
            parsed_data: Parsed card data

        Returns:
            Formatted string like "Ace of Hearts, King of Spades"
        """
        cards = parsed_data.get("cards", [])
        if not cards:
            return "No cards detected"

        formatted_cards = []
        for card in cards:
            rank = card.get("rank", "?")
            suit = card.get("suit", "?")
            formatted_cards.append(f"{rank} of {suit}")

        return ", ".join(formatted_cards)
