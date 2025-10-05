# Poke - Poker AI Assistant Backend

Simple FastAPI backend for poker game with AI decision-making.

## Setup

1. Install dependencies:
```bash
uv sync
```

2. Set environment variables:
```bash
export HF_TOKEN=your_huggingface_token
export HF_MODEL_ID=your-username/your-model-name
export GEMINI_API_KEY=your_gemini_api_key
```

3. Run the server:
```bash
uv run python main.py
```

Or with uvicorn directly:
```bash
uv run uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

## API Endpoints

- `POST /game/start` - Start a new game
  - Body: `{ "player_amount": 1000, "buy_in": 50, "num_players": 6 }`
  
- `POST /game/{game_id}/cards` - Upload player's hole cards image
  - Form data with image file
  
- `POST /game/{game_id}/community` - Upload community cards and progress phase
  - Form data with image file
  - Progresses through: preflop → flop → turn → river → showdown
  
- `POST /game/{game_id}/action` - Record player action
  - Body: `{ "action": "call", "player_index": 1, "amount": null }`
  
- `GET /game/{game_id}/decision` - Get AI decision for user's turn

- `GET /game/{game_id}/state` - Get current game state (includes phase)

## Architecture

- **main.py**: FastAPI app with all routes and game state management
- **ai_service.py**: AI integration (HuggingFace + Gemini via Google GenAI SDK)

### AI Decision Flow

1. **HuggingFace SLM**: Analyzes game context (pot odds, stack size, player actions)
2. **Gemini (via Google GenAI SDK)**: Takes HF analysis and produces structured JSON decision
   - Uses Pydantic schema for structured output
   - Returns: action, amount, reasoning, confidence

Game state is stored in-memory (simple dictionary). No database needed for MVP.
