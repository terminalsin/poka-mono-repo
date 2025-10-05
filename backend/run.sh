#!/bin/bash
# Quick start script for the Poke backend

cd "$(dirname "$0")"

# Check if .env exists
if [ ! -f .env ]; then
    echo "⚠️  Warning: .env file not found. Copying from .env.example..."
    cp .env.example .env
    echo "Please edit .env with your API keys before running the server."
    exit 1
fi

echo "🚀 Starting Poke backend..."
uv run uvicorn main:app --reload --host 0.0.0.0 --port 8000

