from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
import base64
import uuid
from datetime import datetime
from ai_service import get_poker_decision
from card_parser_service import CardParserService

app = FastAPI(title="Poke - Poker AI Assistant")

# CORS middleware for Next.js frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize card parser service
card_parser = CardParserService()

# In-memory storage for games
games = {}


class StartGameRequest(BaseModel):
    player_amount: float
    buy_in: float
    num_players: int
    small_blind: float
    big_blind: float


class ActionRequest(BaseModel):
    action: str  # call, raise, check, fold
    amount: Optional[float] = None
    player_index: int  # which player is taking this action


class Game:
    def __init__(
        self,
        player_amount: float,
        buy_in: float,
        num_players: int,
        small_blind: float,
        big_blind: float,
    ):
        self.id = str(uuid.uuid4())
        self.player_amount = player_amount
        self.buy_in = buy_in
        self.num_players = num_players
        self.small_blind = small_blind
        self.big_blind = big_blind
        self.current_pot = 0.0

        # Player stacks - all players start with same amount
        self.player_stacks = {i: player_amount for i in range(num_players)}
        self.user_stack = player_amount  # Keep for compatibility

        # Cards
        self.user_cards = None  # Base64 encoded image
        self.user_cards_parsed = None  # Parsed card data from Gemini
        self.community_cards_images = {}  # {phase: base64_image}
        self.community_cards_parsed = {}  # {phase: parsed_data}
        self.all_community_cards = []  # Combined list of all community cards

        # Game state
        self.actions_history = []
        self.folded_players = set()  # Set of player indices who have folded
        self.current_player = 1  # 0 is user, 1+ are other players
        self.dealer_button = 0  # Dealer button position
        self.created_at = datetime.now()
        self.is_active = False
        self.phase = "preflop"  # preflop, flop, turn, river, showdown
        self.round_actions = []  # Actions in current betting round
        self.round_number = 1
        self.needs_flop = False
        self.needs_turn = False
        self.needs_river = False

        # Betting round tracking
        self.current_bet = 0.0  # Current bet to call
        self.player_bets_this_round = {
            i: 0.0 for i in range(num_players)
        }  # Amount each player has bet this round
        self.last_aggressor = None  # Player who made the last raise
        self.players_acted = set()  # Players who have acted in this round

        # Showdown
        self.opponent_cards = {}  # {player_index: parsed_cards}
        self.needs_showdown = False
        self.showdown_winner = None


@app.get("/")
def root():
    return {"message": "Poke API - Poker AI Assistant"}


@app.post("/game/start")
def start_game(request: StartGameRequest):
    """Start a new poker game session"""
    if request.num_players < 2 or request.num_players > 10:
        raise HTTPException(
            status_code=400, detail="Number of players must be between 2 and 10"
        )

    if request.buy_in <= 0 or request.player_amount <= 0:
        raise HTTPException(
            status_code=400, detail="Buy-in and player amount must be positive"
        )

    if request.small_blind <= 0 or request.big_blind <= 0:
        raise HTTPException(status_code=400, detail="Blinds must be positive")

    game = Game(
        request.player_amount,
        request.buy_in,
        request.num_players,
        request.small_blind,
        request.big_blind,
    )
    games[game.id] = game

    return {
        "game_id": game.id,
        "player_amount": game.player_amount,
        "buy_in": game.buy_in,
        "num_players": game.num_players,
        "message": "Game created. Now upload your cards to start.",
    }


@app.post("/game/{game_id}/cards")
async def upload_cards(game_id: str, file: UploadFile = File(...)):
    """Upload player's cards image, parse them with Gemini, and activate the game"""
    if game_id not in games:
        raise HTTPException(status_code=404, detail="Game not found")

    game = games[game_id]

    # Read and encode image
    contents = await file.read()
    encoded_image = base64.b64encode(contents).decode("utf-8")

    # Parse cards using Gemini Vision API
    try:
        parsed_cards = await card_parser.parse_cards_from_bytes(contents)

        # Validate that we got 2 cards (a poker hand)
        if not card_parser.validate_poker_hand(parsed_cards):
            cards_found = len(parsed_cards.get("cards", []))
            raise HTTPException(
                status_code=400,
                detail=f"Invalid poker hand. Expected 2 cards, found {cards_found}. "
                f"Notes: {parsed_cards.get('notes', 'Unknown error')}",
            )

        # Store both raw image and parsed data
        game.user_cards = encoded_image
        game.user_cards_parsed = parsed_cards
        game.is_active = True
        game.phase = "preflop"

        # Post blinds - small blind after dealer, big blind after small blind
        small_blind_pos = (game.dealer_button + 1) % game.num_players
        big_blind_pos = (game.dealer_button + 2) % game.num_players

        # Deduct blinds from stacks
        game.player_stacks[small_blind_pos] -= game.small_blind
        game.player_stacks[big_blind_pos] -= game.big_blind
        game.current_pot = game.small_blind + game.big_blind

        # Set up betting round state for preflop
        game.current_bet = game.big_blind  # Big blind is the current bet to call
        game.player_bets_this_round[small_blind_pos] = game.small_blind
        game.player_bets_this_round[big_blind_pos] = game.big_blind
        game.last_aggressor = big_blind_pos  # Big blind is initial aggressor
        game.players_acted = {small_blind_pos, big_blind_pos}  # Blinds have acted

        # Update user stack if user is a blind
        if small_blind_pos == 0:
            game.user_stack = game.player_stacks[0]
        elif big_blind_pos == 0:
            game.user_stack = game.player_stacks[0]

        # First action is after big blind (unless heads up)
        game.current_player = (big_blind_pos + 1) % game.num_players

        # Record blind actions
        game.actions_history.append(
            {
                "player_index": small_blind_pos,
                "action": "small_blind",
                "amount": game.small_blind,
                "timestamp": datetime.now().isoformat(),
                "pot_after": game.small_blind,
            }
        )
        game.actions_history.append(
            {
                "player_index": big_blind_pos,
                "action": "big_blind",
                "amount": game.big_blind,
                "timestamp": datetime.now().isoformat(),
                "pot_after": game.current_pot,
            }
        )

        # Format cards for display
        cards_display = card_parser.format_cards_display(parsed_cards)

        return {
            "game_id": game_id,
            "message": "Cards uploaded and parsed successfully!",
            "cards": parsed_cards.get("cards", []),
            "cards_display": cards_display,
            "confidence": parsed_cards.get("confidence", "unknown"),
            "current_pot": game.current_pot,
            "current_bet": game.current_bet,
            "current_player": game.current_player,
            "phase": game.phase,
            "dealer_button": game.dealer_button,
            "small_blind": game.small_blind,
            "big_blind": game.big_blind,
            "player_stacks": game.player_stacks,
            "player_bets": game.player_bets_this_round,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to parse cards: {str(e)}")


@app.post("/game/{game_id}/community")
async def upload_community_cards(game_id: str, file: UploadFile = File(...)):
    """Upload community cards, parse them with Gemini, and progress to next phase"""
    if game_id not in games:
        raise HTTPException(status_code=404, detail="Game not found")

    game = games[game_id]

    if not game.is_active:
        raise HTTPException(status_code=400, detail="Game is not active")

    # Read and encode image
    contents = await file.read()
    encoded_image = base64.b64encode(contents).decode("utf-8")

    # Parse community cards using Gemini Vision API
    try:
        parsed_cards = await card_parser.parse_cards_from_bytes(contents)

        # Validate expected number of cards based on phase
        expected_cards = {
            "preflop": 3,  # Flop
            "flop": 1,  # Turn
            "turn": 1,  # River
        }

        cards_found = len(parsed_cards.get("cards", []))
        expected = expected_cards.get(game.phase, 0)

        if expected > 0 and cards_found != expected:
            raise HTTPException(
                status_code=400,
                detail=f"Expected {expected} card(s) for {game.phase} phase, found {cards_found}. "
                f"Notes: {parsed_cards.get('notes', 'Unknown error')}",
            )

        # Determine which phase we're uploading for
        upload_phase = None
        if game.phase == "preflop":
            upload_phase = "flop"
            game.needs_flop = False
        elif game.phase == "flop":
            upload_phase = "turn"
            game.needs_turn = False
        elif game.phase == "turn":
            upload_phase = "river"
            game.needs_river = False

        # Store both raw image and parsed data by phase
        if upload_phase:
            game.community_cards_images[upload_phase] = encoded_image
            game.community_cards_parsed[upload_phase] = parsed_cards

            # Add to all_community_cards list
            for card in parsed_cards.get("cards", []):
                game.all_community_cards.append(card)

        # Progress to next phase
        phase_progression = {
            "preflop": "flop",
            "flop": "turn",
            "turn": "river",
            "river": "showdown",
        }

        old_phase = game.phase
        game.phase = phase_progression.get(game.phase, "showdown")

        # Reset betting state for new round
        game.round_actions = []
        game.current_bet = 0.0
        game.player_bets_this_round = {i: 0.0 for i in range(game.num_players)}
        game.last_aggressor = None
        game.players_acted = set()

        # Start new betting round after dealer button
        game.current_player = (game.dealer_button + 1) % game.num_players
        # Skip folded players
        while game.current_player in game.folded_players:
            game.current_player = (game.current_player + 1) % game.num_players

        # Format cards for display
        cards_display = card_parser.format_cards_display(parsed_cards)

        return {
            "game_id": game_id,
            "message": f"Community cards uploaded and parsed. Progressed from {old_phase} to {game.phase}",
            "cards": parsed_cards.get("cards", []),
            "cards_display": cards_display,
            "confidence": parsed_cards.get("confidence", "unknown"),
            "phase": game.phase,
            "current_player": game.current_player,
            "all_community_cards": game.all_community_cards,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Failed to parse community cards: {str(e)}"
        )


@app.post("/game/{game_id}/opponent/{player_index}/cards")
async def upload_opponent_cards(game_id: str, player_index: int, file: UploadFile = File(...)):
    """Upload opponent's cards for showdown"""
    if game_id not in games:
        raise HTTPException(status_code=404, detail="Game not found")

    game = games[game_id]

    if game.phase != "showdown":
        raise HTTPException(status_code=400, detail="Not in showdown phase")

    # Read and parse opponent cards
    contents = await file.read()
    
    try:
        parsed_cards = await card_parser.parse_cards_from_bytes(contents)
        
        # Validate that we got 2 cards
        if not card_parser.validate_poker_hand(parsed_cards):
            cards_found = len(parsed_cards.get("cards", []))
            raise HTTPException(
                status_code=400,
                detail=f"Invalid poker hand. Expected 2 cards, found {cards_found}."
            )
        
        # Store opponent cards
        game.opponent_cards[player_index] = parsed_cards
        
        # Check if we have all opponents' cards (excluding folded players)
        active_players = [
            i for i in range(game.num_players) 
            if i not in game.folded_players
        ]
        
        # We need cards for all active players except user (player 0)
        opponents_needed = [p for p in active_players if p != 0]
        all_cards_uploaded = all(p in game.opponent_cards for p in opponents_needed)
        
        return {
            "game_id": game_id,
            "player_index": player_index,
            "cards": parsed_cards.get("cards", []),
            "all_cards_uploaded": all_cards_uploaded,
            "message": "Opponent cards uploaded" if not all_cards_uploaded else "All cards uploaded. Ready to determine winner."
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to parse cards: {str(e)}")


@app.post("/game/{game_id}/evaluate")
async def evaluate_showdown(game_id: str):
    """Evaluate all hands and determine winner"""
    if game_id not in games:
        raise HTTPException(status_code=404, detail="Game not found")

    game = games[game_id]

    if game.phase != "showdown":
        raise HTTPException(status_code=400, detail="Not in showdown phase")

    # Get active players
    active_players = [
        i for i in range(game.num_players) 
        if i not in game.folded_players
    ]

    # Build hand evaluation prompt for Gemini
    hands_description = []
    
    # Add user's hand (player 0)
    user_cards = game.user_cards_parsed.get("cards", [])
    user_hand = f"Player 0 (You): {', '.join([f'{c['rank']} of {c['suit']}' for c in user_cards])}"
    hands_description.append(user_hand)
    
    # Add opponent hands
    for player_idx in active_players:
        if player_idx == 0:
            continue  # Skip user, already added
        if player_idx in game.opponent_cards:
            opp_cards = game.opponent_cards[player_idx].get("cards", [])
            opp_hand = f"Player {player_idx}: {', '.join([f'{c['rank']} of {c['suit']}' for c in opp_cards])}"
            hands_description.append(opp_hand)
    
    # Community cards
    community = [f"{c['rank']} of {c['suit']}" for c in game.all_community_cards]
    community_str = ", ".join(community)
    
    prompt = f"""
You are a poker hand evaluator. Determine the winner of this Texas Hold'em hand.

Community Cards: {community_str}

Player Hands:
{chr(10).join(hands_description)}

Evaluate each player's best 5-card poker hand using their 2 cards plus the 5 community cards.
Determine the winner based on standard poker hand rankings.

Return the result as JSON with:
- winner: the player index (0, 1, 2, etc.) who has the best hand
- winning_hand: description of the winning hand (e.g., "Pair of Aces", "Flush", "Straight")
- all_hands: object with each player's best hand description

If there's a tie, return the lowest player index as winner.
"""

    try:
        from google import genai
        from google.genai import types
        import json
        
        gemini_client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
        
        response = gemini_client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema={
                    "type": "object",
                    "properties": {
                        "winner": {"type": "number"},
                        "winning_hand": {"type": "string"},
                        "all_hands": {"type": "object"}
                    },
                    "required": ["winner", "winning_hand", "all_hands"]
                }
            )
        )
        
        result = json.loads(response.text or "{}")
        winner_idx = int(result.get("winner", 0))
        
        # Award pot to winner
        game.player_stacks[winner_idx] += game.current_pot
        if winner_idx == 0:
            game.user_stack = game.player_stacks[0]
        
        game.showdown_winner = winner_idx
        
        return {
            "game_id": game_id,
            "winner": winner_idx,
            "winning_hand": result.get("winning_hand", "Unknown"),
            "all_hands": result.get("all_hands", {}),
            "pot_amount": game.current_pot,
            "player_stacks": game.player_stacks
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to evaluate hands: {str(e)}")


@app.post("/game/{game_id}/action")
def record_action(game_id: str, action: ActionRequest):
    """Record an action by any player"""
    if game_id not in games:
        raise HTTPException(status_code=404, detail="Game not found")

    game = games[game_id]

    if not game.is_active:
        raise HTTPException(
            status_code=400, detail="Game is not active. Upload cards first."
        )

    # Validate action
    valid_actions = ["call", "raise", "check", "fold", "all-in"]
    if action.action.lower() not in valid_actions:
        raise HTTPException(
            status_code=400, detail=f"Invalid action. Must be one of: {valid_actions}"
        )

    player_idx = action.player_index
    amount_used = None

    # Handle different actions
    if action.action.lower() == "fold":
        # Mark player as folded
        game.folded_players.add(player_idx)

    elif action.action.lower() == "check":
        # Can only check if there's no bet to call
        if game.current_bet > game.player_bets_this_round[player_idx]:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot check. Must call ${game.current_bet - game.player_bets_this_round[player_idx]}",
            )
        amount_used = 0

    elif action.action.lower() == "call":
        # Call the current bet
        call_amount = game.current_bet - game.player_bets_this_round[player_idx]

        # Limit to available stack (all-in if necessary)
        if call_amount > game.player_stacks[player_idx]:
            call_amount = game.player_stacks[player_idx]

        game.player_stacks[player_idx] -= call_amount
        game.player_bets_this_round[player_idx] += call_amount
        game.current_pot += call_amount
        amount_used = call_amount

        if player_idx == 0:
            game.user_stack = game.player_stacks[0]

    elif action.action.lower() == "raise":
        if action.amount is None or action.amount <= 0:
            raise HTTPException(
                status_code=400, detail="Raise requires a positive amount"
            )

        # Calculate total amount needed (call current bet + raise amount)
        call_amount = game.current_bet - game.player_bets_this_round[player_idx]
        total_bet = call_amount + action.amount

        # Check if player has enough
        if total_bet > game.player_stacks[player_idx]:
            raise HTTPException(
                status_code=400,
                detail=f"Not enough chips. Have ${game.player_stacks[player_idx]}, need ${total_bet}",
            )

        # Process the raise
        game.player_stacks[player_idx] -= total_bet
        game.player_bets_this_round[player_idx] += total_bet
        game.current_pot += total_bet
        game.current_bet = game.player_bets_this_round[player_idx]  # New bet to call
        game.last_aggressor = player_idx
        game.players_acted = {player_idx}  # Reset - everyone needs to act again
        amount_used = total_bet

        if player_idx == 0:
            game.user_stack = game.player_stacks[0]

    elif action.action.lower() == "all-in":
        # All-in: player bets their entire stack
        all_in_amount = game.player_stacks[player_idx]
        game.player_bets_this_round[player_idx] += all_in_amount
        game.current_pot += all_in_amount
        game.player_stacks[player_idx] = 0

        # If this raises the bet, update betting state
        if game.player_bets_this_round[player_idx] > game.current_bet:
            game.current_bet = game.player_bets_this_round[player_idx]
            game.last_aggressor = player_idx
            game.players_acted = {player_idx}

        amount_used = all_in_amount
        if player_idx == 0:
            game.user_stack = 0

    # Mark this player as having acted
    game.players_acted.add(player_idx)

    # Record action
    action_record = {
        "player_index": player_idx,
        "action": action.action.lower(),
        "amount": amount_used,
        "timestamp": datetime.now().isoformat(),
        "pot_after": game.current_pot,
    }
    game.actions_history.append(action_record)

    # Check if only one player remains (all others folded)
    active_players = [
        i for i in range(game.num_players) if i not in game.folded_players
    ]

    if len(active_players) == 1:
        # Winner! Award pot to last remaining player
        winner_index = active_players[0]
        game.player_stacks[winner_index] += game.current_pot
        if winner_index == 0:
            game.user_stack = game.player_stacks[0]

        return {
            "game_id": game_id,
            "action_recorded": action_record,
            "current_pot": 0,
            "winner": winner_index,
            "won_amount": game.current_pot,
            "message": f"Player {winner_index} wins ${game.current_pot}! All others folded.",
            "player_stacks": game.player_stacks,
            "player_bets": game.player_bets_this_round,
            "round_complete": True,
        }

    # Move to next player, skipping folded players
    game.current_player = (game.current_player + 1) % game.num_players
    while game.current_player in game.folded_players:
        game.current_player = (game.current_player + 1) % game.num_players

    # Check if betting round is complete
    needs_community_upload = False
    betting_round_complete = False

    # Betting round is complete when:
    # 1. All active players have acted
    # 2. All active players have matched the current bet (or are all-in)
    active_not_all_in = [i for i in active_players if game.player_stacks[i] > 0]

    if len(active_not_all_in) <= 1:
        # Only one player with chips left, round is complete
        betting_round_complete = True
    elif all(p in game.players_acted for p in active_not_all_in):
        # Check if all players have matched the current bet
        all_matched = all(
            game.player_bets_this_round[p] == game.current_bet
            or game.player_stacks[p] == 0
            for p in active_players
        )
        if all_matched:
            betting_round_complete = True

    # If betting round is complete, prepare for next phase
    if betting_round_complete:
        if game.phase == "preflop":
            game.needs_flop = True
            needs_community_upload = "flop"
        elif game.phase == "flop":
            game.needs_turn = True
            needs_community_upload = "turn"
        elif game.phase == "turn":
            game.needs_river = True
            needs_community_upload = "river"
        elif game.phase == "river":
            # Showdown - need to upload opponent cards
            game.phase = "showdown"
            game.needs_showdown = True

    # Check if it's user's turn (player 0)
    is_user_turn = game.current_player == 0

    return {
        "game_id": game_id,
        "action_recorded": action_record,
        "current_pot": game.current_pot,
        "current_player": game.current_player,
        "current_bet": game.current_bet,
        "is_user_turn": is_user_turn,
        "folded_players": list(game.folded_players),
        "player_stacks": game.player_stacks,
        "player_bets": game.player_bets_this_round,
        "needs_community_upload": needs_community_upload,
        "needs_showdown": game.needs_showdown,
        "phase": game.phase,
        "message": "Your turn! Get AI decision."
        if is_user_turn
        else "Action recorded.",
    }


@app.get("/game/{game_id}/decision")
async def get_decision(game_id: str):
    """Get AI decision for user's turn"""
    if game_id not in games:
        raise HTTPException(status_code=404, detail="Game not found")

    game = games[game_id]

    if not game.is_active:
        raise HTTPException(status_code=400, detail="Game is not active")

    if game.current_player != 0:
        raise HTTPException(status_code=400, detail="Not user's turn")

    if not game.user_cards:
        raise HTTPException(status_code=400, detail="No cards uploaded")

    # Prepare context for AI
    context = {
        "player_amount": game.player_amount,
        "user_stack": game.user_stack,
        "buy_in": game.buy_in,
        "current_pot": game.current_pot,
        "num_players": game.num_players,
        "phase": game.phase,
        "actions_history": game.actions_history,
        "cards_image": game.user_cards,
        "cards_parsed": game.user_cards_parsed,
        "community_cards_parsed": game.community_cards_parsed,
    }

    try:
        decision = await get_poker_decision(context)
        print(decision)
        return {
            "game_id": game_id,
            "decision": decision,
            "current_pot": game.current_pot,
            "user_stack": game.user_stack,
        }
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Error getting AI decision: {str(e)}"
        )


@app.get("/game/{game_id}/state")
def get_game_state(game_id: str):
    """Get current game state"""
    if game_id not in games:
        raise HTTPException(status_code=404, detail="Game not found")

    game = games[game_id]

    return {
        "game_id": game_id,
        "player_amount": game.player_amount,
        "user_stack": game.user_stack,
        "buy_in": game.buy_in,
        "num_players": game.num_players,
        "current_pot": game.current_pot,
        "current_bet": game.current_bet,
        "current_player": game.current_player,
        "is_active": game.is_active,
        "has_cards": game.user_cards is not None,
        "parsed_cards": game.user_cards_parsed,
        "all_community_cards": game.all_community_cards,
        "actions_history": game.actions_history,
        "is_user_turn": game.current_player == 0,
        "phase": game.phase,
        "folded_players": list(game.folded_players),
        "player_stacks": game.player_stacks,
        "player_bets": game.player_bets_this_round,
        "dealer_button": game.dealer_button,
        "small_blind": game.small_blind,
        "big_blind": game.big_blind,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
