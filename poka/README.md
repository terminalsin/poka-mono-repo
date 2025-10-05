# Poke - AI Poker Assistant Frontend

Elegant black & white serif design with an authentic poker table experience and smooth animations.

## Setup

1. Install dependencies:
```bash
npm install
```

2. Set environment variable (optional):
Create a `.env.local` file:
```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

If not set, it defaults to `http://localhost:8000`.

3. Run the development server:
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Features

- **🎴 Authentic Poker Table**: Players positioned around an oval felt table
- **✨ Framer Motion Animations**: Smooth transitions and turn indicators
- **🎯 Dynamic Turn System**: Visual indicators move around the table
- **🤖 AI Decisions**: Get AI-powered recommendations with reasoning
- **💰 Live Pot Updates**: Animated pot display in the center
- **🎮 Intuitive Controls**: Easy action buttons at the bottom

## How It Works

1. **Setup**: Enter your starting stack, buy-in amount, and number of players
2. **Upload**: Take a picture of your cards to start the session
3. **Play**: 
   - Players are positioned around the poker table
   - Turn indicator animates to show whose turn it is
   - Record each player's action as the game progresses
4. **AI Help**: When it's your turn, get an AI decision with reasoning and confidence level

## UI Design

- **Color Palette**: Minimalist black & white with subtle grays
- **Typography**: Elegant serif fonts (Playfair Display & Cormorant Garamond)
- **Poker Table**: White oval table with bold black border
- **Player Cards**: Positioned dynamically around the table (you're always at bottom center)
- **Turn Animations**: Pulsing shadow and arrow indicator for active player
- **Control Panel**: Fixed bottom panel with crisp black and white action buttons
- **Pot Display**: Center of table with bold typography

The AI combines insights from a fine-tuned HuggingFace model with Gemini's strategic analysis to provide optimal poker decisions.
