# Poke - AI Poker Assistant

A full-stack poker assistant application that uses AI to help you make optimal decisions during poker games.

## Architecture

- **Backend**: FastAPI (Python) - `/backend`
- **Frontend**: Next.js (TypeScript/React) - `/poka`
- **AI Services**: HuggingFace fine-tuned model + Gemini via OpenAI SDK

## Quick Start

### 1. Backend Setup

```bash
cd backend

# Set environment variables
export HF_TOKEN=your_huggingface_token
export HF_MODEL_ID=your-username/your-model-name
export GEMINI_API_KEY=your_gemini_api_key

# Install dependencies
uv sync

# Run the server
uv run python main.py
```

Backend will run on `http://localhost:8000`

### 2. Frontend Setup

```bash
cd poka

# Install dependencies
npm install

# (Optional) Create .env.local with:
# NEXT_PUBLIC_API_URL=http://localhost:8000

# Run development server
npm run dev
```

Frontend will run on `http://localhost:3000`

## How to Use

1. **Start Game**
   - Enter your stack amount (e.g., $1000)
   - Set the buy-in (e.g., $50)
   - Specify number of players (2-10)

2. **Upload Cards**
   - Take a picture of your poker cards
   - Upload to start the game session

3. **Play**
   - Record other players' actions (call, raise, check, fold)
   - When it's your turn, click "Get AI Decision"
   - AI will analyze the game state and provide:
     - Recommended action
     - Raise amount (if applicable)
     - Reasoning
     - Confidence level

## AI Decision Flow

1. **Context Analysis**: Game state is sent to your fine-tuned HuggingFace model for strategic insights
2. **Decision Structuring**: HuggingFace response is passed to Gemini (via Google GenAI SDK) for structured JSON output
   - Uses Pydantic schema for type-safe structured responses
   - Returns action, amount, reasoning, and confidence level
3. **Response**: You get a clear action recommendation with reasoning displayed in the UI

## Features

✅ Simple, MVP-focused architecture  
✅ No authentication needed  
✅ In-memory game state (no database)  
✅ Real-time AI decision-making  
✅ Elegant black & white serif aesthetic  
✅ Authentic poker table UI with minimalist design  
✅ Framer Motion animations for turns and actions  
✅ Players positioned dynamically around the table  
✅ Animated turn indicators and pot updates  
✅ Premium typography (Playfair Display & Cormorant Garamond)  

## Tech Stack

**Backend:**
- FastAPI
- HuggingFace Hub
- Google GenAI SDK (for Gemini with structured output)
- Pydantic
- Uvicorn

**Frontend:**
- Next.js 15
- React 19
- TailwindCSS 4
- TypeScript
- Framer Motion (animations)

## API Endpoints

- `POST /game/start` - Create new game
- `POST /game/{id}/cards` - Upload card image
- `POST /game/{id}/action` - Record player action
- `GET /game/{id}/decision` - Get AI decision
- `GET /game/{id}/state` - Get game state

## Project Structure

```
training/
├── backend/           # FastAPI backend
│   ├── main.py       # All routes and game logic
│   ├── ai_service.py # HuggingFace + Gemini integration
│   └── pyproject.toml
├── poka/             # Next.js frontend
│   ├── app/
│   │   ├── page.tsx  # Main game interface
│   │   └── layout.tsx
│   └── package.json
└── README.md         # This file
```

## Environment Variables

**Backend:**
- `HF_TOKEN` - HuggingFace API token
- `HF_MODEL_ID` - Your fine-tuned model ID (e.g., username/model-name)
- `GEMINI_API_KEY` - Google Gemini API key

**Frontend:**
- `NEXT_PUBLIC_API_URL` - Backend API URL (defaults to http://localhost:8000)

## Notes

- Game state is stored in-memory (resets on server restart)
- No database required for MVP
- Simple, straightforward code structure
- AI services are separated into their own module
- Everything else is kept simple and inline

