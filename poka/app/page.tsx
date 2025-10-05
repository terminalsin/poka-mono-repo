"use client";

import { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

type GameState = {
  gameId: string;
  playerAmount: number;
  userStack: number;
  buyIn: number;
  numPlayers: number;
  currentPot: number;
  currentBet: number;
  currentPlayer: number;
  isActive: boolean;
  hasCards: boolean;
  hasCommunityCards: boolean;
  isUserTurn: boolean;
  phase: string;
  parsedCards?: {
    cards: Array<{ rank: string; suit: string }>;
    confidence: string;
    cards_display?: string;
  };
  foldedPlayers: number[];
  playerStacks: { [key: number]: number };
  playerBets: { [key: number]: number };
  dealerButton: number;
  smallBlind: number;
  bigBlind: number;
  allCommunityCards: Array<{ rank: string; suit: string }>;
  needsCommunityUpload?: string | false;
};

type AIDecision = {
  action: string;
  amount: number | null;
  reasoning: string;
  confidence: string;
};

// Helper to convert HEIC to JPEG
const convertHeicToJpeg = async (file: File): Promise<File> => {
  if (file.type === "image/heic" || file.name.toLowerCase().endsWith('.heic')) {
    try {
      // Dynamically import heic2any only on the client side when needed
      const heic2any = (await import("heic2any")).default;

      const convertedBlob = await heic2any({
        blob: file,
        toType: "image/jpeg",
        quality: 0.9,
      });

      // heic2any can return Blob or Blob[], handle both cases
      const blob = Array.isArray(convertedBlob) ? convertedBlob[0] : convertedBlob;

      // Create a new File from the converted Blob
      return new File([blob], file.name.replace(/\.heic$/i, '.jpg'), {
        type: "image/jpeg",
      });
    } catch (error) {
      console.error("HEIC conversion failed:", error);
      throw new Error("Failed to convert HEIC image. Please try a different format.");
    }
  }
  return file;
};

// Helper to get suit symbol
const getSuitSymbol = (suit: string) => {
  const suitMap: { [key: string]: string } = {
    "hearts": "♥",
    "diamonds": "♦",
    "clubs": "♣",
    "spades": "♠",
  };
  return suitMap[suit.toLowerCase()] || suit;
};

// Helper to get suit color
const getSuitColor = (suit: string) => {
  const lowerSuit = suit.toLowerCase();
  if (lowerSuit === "hearts" || lowerSuit === "diamonds") {
    return "text-red-600";
  }
  return "text-black";
};

// Calculate player positions around the table (ReactPoker exact positioning)
const getPlayerPosition = (index: number) => {
  // Exact positions from ReactPoker CSS
  const positions: { [key: string]: { bottom?: string; top?: string; left?: string; right?: string; transform?: string } } = {
    // P0 - User at bottom center
    '0': { bottom: '10%', left: '46%' },
    // P1 - Bottom left
    '1': { bottom: '7%', left: '23%' },
    // P2 - Middle left
    '2': { bottom: '32%', left: '6%' },
    // P3 - Middle right  
    '3': { bottom: '75%', left: '23%' },
    // P4 - Bottom right
    '4': { bottom: '75%', left: '47%' },
    // P5 - Top center (if 6 players)
    '5': { bottom: '75%', left: '70%' },
    // P6 - Top right (if 6 players)
    '6': { bottom: '20%', left: '70%' },
    // P7 - Top left (if 6 players)
    '7': { bottom: '45%', left: '90%' },
    '8': { bottom: '0%', left: '29%' },
  };

  console.log(positions[index.toString()]);

  return positions[index.toString()] || positions['0'];
};

export default function Home() {
  const [step, setStep] = useState<"landing" | "setup" | "upload" | "playing">("landing");
  const [playerAmount, setPlayerAmount] = useState("1000");
  const [buyIn, setBuyIn] = useState("50");
  const [numPlayers, setNumPlayers] = useState("3");
  const [smallBlind, setSmallBlind] = useState("50");
  const [bigBlind, setBigBlind] = useState("100");
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [aiDecision, setAiDecision] = useState<AIDecision | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorTimeout, setErrorTimeout] = useState<NodeJS.Timeout | null>(null);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [communityImage, setCommunityImage] = useState<File | null>(null);
  const [communityPreview, setCommunityPreview] = useState<string | null>(null);
  const [showCommunityUpload, setShowCommunityUpload] = useState(false);
  const [recentActions, setRecentActions] = useState<Array<{player: number; action: string; amount?: number}>>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const communityInputRef = useRef<HTMLInputElement>(null);

  // Helper to set error with auto-dismiss
  const showError = (message: string) => {
    if (errorTimeout) clearTimeout(errorTimeout);
    setError(message);
    const timeout = setTimeout(() => setError(""), 5000); // Auto-dismiss after 5 seconds
    setErrorTimeout(timeout);
  };

  const startGame = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/game/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player_amount: parseFloat(playerAmount),
          buy_in: parseFloat(buyIn),
          num_players: parseInt(numPlayers),
          small_blind: parseFloat(smallBlind),
          big_blind: parseFloat(bigBlind),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to start game");

      setGameState({
        gameId: data.game_id,
        playerAmount: data.player_amount,
        userStack: data.player_amount,
        buyIn: data.buy_in,
        numPlayers: data.num_players,
        currentPot: 0,
        currentBet: 0,
        currentPlayer: 1,
        isActive: false,
        hasCards: false,
        hasCommunityCards: false,
        isUserTurn: false,
        phase: "preflop",
        foldedPlayers: [],
        playerStacks: {},
        playerBets: {},
        dealerButton: 0,
        smallBlind: data.buy_in,
        bigBlind: data.buy_in * 2,
        allCommunityCards: [],
      });
      setStep("upload");
    } catch (err) {
      showError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        // Convert HEIC to JPEG if necessary
        const convertedFile = await convertHeicToJpeg(file);
        setSelectedImage(convertedFile);
        const reader = new FileReader();
        reader.onloadend = () => {
          setImagePreview(reader.result as string);
        };
        reader.readAsDataURL(convertedFile);
      } catch (error) {
        showError(error instanceof Error ? error.message : "Failed to process image");
      }
    }
  };

  const uploadCards = async () => {
    if (!selectedImage || !gameState) return;

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedImage);

      const res = await fetch(`${API_URL}/game/${gameState.gameId}/cards`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to upload cards");

      setGameState({
        ...gameState,
        currentPot: data.current_pot,
        currentBet: data.current_bet || 0,
        currentPlayer: data.current_player,
        isActive: true,
        hasCards: true,
        hasCommunityCards: false,
        isUserTurn: data.current_player === 0,
        phase: data.phase || "preflop",
        parsedCards: {
          cards: data.cards || [],
          confidence: data.confidence || "unknown",
          cards_display: data.cards_display,
        },
        foldedPlayers: [],
        playerStacks: data.player_stacks || {},
        playerBets: data.player_bets || {},
        dealerButton: data.dealer_button || 0,
        smallBlind: data.small_blind || gameState.buyIn,
        bigBlind: data.big_blind || gameState.buyIn * 2,
        allCommunityCards: [],
      });
      setStep("playing");
    } catch (err) {
      showError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const recordAction = async (action: string, playerIndex: number, amount?: number) => {
    if (!gameState) return;

    setLoading(true);
    setAiDecision(null);
    try {
      const res = await fetch(`${API_URL}/game/${gameState.gameId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          player_index: playerIndex,
          amount: amount || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to record action");

      // Add action to recent actions for display
      setRecentActions(prev => [...prev, {
        player: playerIndex,
        action: action,
        amount: amount
      }].slice(-5)); // Keep only last 5 actions

      // Auto-dismiss action after 3 seconds
      setTimeout(() => {
        setRecentActions(prev => prev.slice(1));
      }, 3000);

      // Check if round is complete (all players folded)
      if (data.round_complete) {
        showError(`Player ${data.winner} wins $${data.won_amount}!`);
        setGameState({
          ...gameState,
          currentPot: 0,
          currentBet: 0,
          playerStacks: data.player_stacks,
          playerBets: data.player_bets || {},
          userStack: data.player_stacks[0] || gameState.userStack,
        });
        return;
      }

      setGameState({
        ...gameState,
        currentPot: data.current_pot,
        currentBet: data.current_bet || 0,
        currentPlayer: data.current_player,
        isUserTurn: data.is_user_turn,
        foldedPlayers: data.folded_players || [],
        playerStacks: data.player_stacks || gameState.playerStacks,
        playerBets: data.player_bets || {},
        userStack: data.player_stacks?.[0] || gameState.userStack,
        needsCommunityUpload: data.needs_community_upload || false,
      });

      // If we need community cards, prompt for upload
      if (data.needs_community_upload) {
        setShowCommunityUpload(true);
      }
      // If it's user's turn, get AI decision
      else if (data.is_user_turn) {
        await getAiDecision();
      }

    } catch (err) {
      showError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const getAiDecision = async () => {
    if (!gameState) return;

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/game/${gameState.gameId}/decision`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to get AI decision");

      if (data.decision && data.decision.action) {
        setAiDecision(data.decision);
      } else {
        throw new Error("Invalid AI decision format");
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : "An error occurred");
      setAiDecision({
        action: "all-in",
        amount: gameState.userStack,
        reasoning: "AI is all in",
        confidence: "high",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCommunityImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        // Convert HEIC to JPEG if necessary
        const convertedFile = await convertHeicToJpeg(file);
        setCommunityImage(convertedFile);
        const reader = new FileReader();
        reader.onloadend = () => {
          setCommunityPreview(reader.result as string);
        };
        reader.readAsDataURL(convertedFile);
      } catch (error) {
        showError(error instanceof Error ? error.message : "Failed to process image");
      }
    }
  };

  const uploadCommunityCards = async () => {
    if (!communityImage || !gameState) return;

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", communityImage);

      const res = await fetch(`${API_URL}/game/${gameState.gameId}/community`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to upload community cards");

      setGameState({
        ...gameState,
        phase: data.phase,
        currentPlayer: data.current_player,
        hasCommunityCards: true,
        isUserTurn: data.current_player === 0,
        allCommunityCards: data.all_community_cards || [],
      });
      setShowCommunityUpload(false);
      setCommunityImage(null);
      setCommunityPreview(null);

      // If it's user's turn after uploading, get AI decision
      if (data.current_player === 0) {
        await getAiDecision();
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center font-sans relative bg-gradient-to-br from-blue-950/10 via-blue-900/20 to-indigo-950/10">
      {/* Logo in top right */}
      {step === "playing" && (
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="fixed top-6 left-6 z-50"
        >
          <div className="border-white px-2 py-2">
            <Image src="/logo.png" alt="POKE" width={150} height={150} />
          </div>
        </motion.div>
      )}
      <AnimatePresence mode="wait">
        {/* Landing Page */}
        {step === "landing" && (
          <motion.div
            key="landing"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="text-center"
          >
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            >
              <Image
                src="/logo.png"
                alt="POKA"
                width={200}
                height={200}
                className="mx-auto mb-6"
              />
            </motion.div>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
              className="text-gray-300 text-xl mb-12 font-light tracking-wide"
            >
              AI-Powered Poker Intelligence
            </motion.p>

            <motion.button
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setStep("setup")}
              className="px-12 py-4 bg-blue-600/40 hover:bg-blue-700/20 text-white font-bold text-lg rounded-lg shadow-lg transition-all"
            >
              Start Game
            </motion.button>
          </motion.div>
        )}

        {/* Setup Page */}
        {step === "setup" && (
          <motion.div
            key="setup"
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -50 }}
            className="w-full max-w-md"
          >
            <div className="bg-white/10 backdrop-blur-md rounded-lg shadow-2xl p-8 border border-white/20">
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="mb-6 p-4 bg-red-500/90 text-white rounded-lg shadow-lg"
                >
                  {error}
                </motion.div>
              )}

              <h2 className="text-3xl font-bold text-white mb-8 text-center">
                Game Setup
              </h2>

              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-medium text-white/90 mb-2">
                    Your Stack
                  </label>
                  <input
                    type="number"
                    value={playerAmount}
                    onChange={(e) => setPlayerAmount(e.target.value)}
                    className="w-full px-4 py-3 bg-white/10 border border-white/30 rounded-lg text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="1000"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-white/90 mb-2">
                    Buy-in
                  </label>
                  <input
                    type="number"
                    value={buyIn}
                    onChange={(e) => setBuyIn(e.target.value)}
                    className="w-full px-4 py-3 bg-white/10 border border-white/30 rounded-lg text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="50"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-white/90 mb-2">
                    Players
                  </label>
                  <input
                    type="number"
                    min="2"
                    max="9"
                    value={numPlayers}
                    onChange={(e) => setNumPlayers(e.target.value)}
                    className="w-full px-4 py-3 bg-white/10 border border-white/30 rounded-lg text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="3"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-white/90 mb-2">
                      Small Blind
                    </label>
                    <input
                      type="number"
                      value={smallBlind}
                      onChange={(e) => setSmallBlind(e.target.value)}
                      className="w-full px-4 py-3 bg-white/10 border border-white/30 rounded-lg text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="50"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-white/90 mb-2">
                      Big Blind
                    </label>
                    <input
                      type="number"
                      value={bigBlind}
                      onChange={(e) => setBigBlind(e.target.value)}
                      className="w-full px-4 py-3 bg-white/10 border border-white/30 rounded-lg text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="100"
                    />
                  </div>
                </div>

                <div className="flex gap-3 pt-4">
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setStep("landing")}
                    className="flex-1 py-3 bg-white/10 hover:bg-white/20 text-white font-medium rounded-lg transition-colors border border-white/30"
                  >
                    Back
                  </motion.button>
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={startGame}
                    disabled={loading}
                    className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg disabled:opacity-50 disabled:cursor-not-allowed shadow-lg transition-colors"
                  >
                    {loading ? "Starting..." : "Begin"}
                  </motion.button>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {step === "upload" && (
          <motion.div
            key="upload"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="w-full max-w-md"
          >
            <div className="bg-white rounded-none shadow-2xl p-10 border border-gray-300">
              <h2 className="text-3xl font-bold text-black mb-8 text-center tracking-tight">
                Your Cards
              </h2>


              <div className="border-2 border-dashed border-gray-400 p-8 text-center bg-gray-50">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.heic,.HEIC"
                  onChange={handleImageSelect}
                  className="hidden"
                />

                {imagePreview ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="space-y-4"
                  >
                    <Image
                      src={imagePreview}
                      alt="Selected cards"
                      width={500}
                      height={300}
                      className="max-h-64 mx-auto border border-gray-300 object-contain"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="text-gray-600 hover:text-black transition-colors text-sm uppercase tracking-wider"
                    >
                      Change
                    </button>
                  </motion.div>
                ) : (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="cursor-pointer py-8"
                  >
                    <div className="text-6xl mb-4">⬆</div>
                    <p className="text-black font-medium mb-2 uppercase tracking-wide">Upload Cards</p>
                    <p className="text-gray-500 text-sm">
                      Click to select image
                    </p>
                  </div>
                )}
              </div>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={uploadCards}
                disabled={loading || !selectedImage}
                className="w-full mt-6 py-5 bg-black text-white font-bold tracking-widest uppercase hover:bg-gray-900 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg transition-colors"
              >
                {loading ? "Processing..." : "Continue"}
              </motion.button>

              <button
                onClick={() => setStep("setup")}
                className="w-full mt-4 text-gray-600 hover:text-black text-sm uppercase tracking-wider"
              >
                ← Back
              </button>
            </div>
          </motion.div>
        )}

        {step === "playing" && gameState && (
          <motion.div
            key="playing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="w-full h-screen flex flex-col items-center justify-center p-4 bg-gradient-to-b from-gray-900 to-black"
          >
            {/* Poker Table Container - ReactPoker Style */}
            <div className="relative w-full max-w-6xl" style={{ height: '650px' }}>
              {/* Table Surface with Oval Shape */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="relative w-full h-full max-w-5xl">
                  {/* Outer Table Border - Using aspect ratio for oval */}
                  <div className="absolute left-0 right-0 rounded-full bg-gradient-to-br from-white to-gray-200 shadow-2xl border-8 border-black"
                    style={{
                      top: '15%',
                      bottom: '15%',
                    }}>
                    {/* Inner Felt Area */}
                    <div className="absolute inset-4 rounded-full bg-white border-4 border-black shadow-inner"
                      style={{
                        backgroundImage: 'radial-gradient(circle, #f5f5f5 0%, #e5e5e5 100%)'
                      }}>
                      {/* Center Area - Community Cards & Pot */}
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
                        {/* Community Cards */}
                        {gameState.allCommunityCards && gameState.allCommunityCards.length > 0 && (
                          <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="flex gap-2"
                          >
                            {gameState.allCommunityCards.map((card, idx) => (
                              <motion.div
                                key={idx}
                                initial={{ opacity: 0, scale: 0 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ delay: idx * 0.1 }}
                                className="bg-white border-2 border-black shadow-lg px-4 py-3 min-w-[60px]"
                              >
                                <div className="text-center">
                                  <div className="text-2xl font-black text-black">
                                    {card.rank}
                                  </div>
                                  <div className={`text-xl ${getSuitColor(card.suit)}`}>
                                    {getSuitSymbol(card.suit)}
                                  </div>
                                </div>
                              </motion.div>
                            ))}
                          </motion.div>
                        )}

                        {/* Pot */}
                        <motion.div
                          key={gameState.currentPot}
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="text-center bg-white/95 px-6 py-3 border-2 border-black shadow-xl"
                        >
                          <div className="text-gray-600 text-[10px] uppercase tracking-widest mb-0.5 font-bold">
                            {gameState.phase.toUpperCase()}
                          </div>
                          <div className="text-black font-black text-4xl mb-0.5">
                            ${gameState.currentPot}
                          </div>
                          <div className="text-gray-600 text-xs uppercase tracking-widest font-bold">
                            Pot
                          </div>
                        </motion.div>

                        {/* Action Feed - Chat Bubbles */}
                        <div className="absolute -bottom-20 left-1/2 transform -translate-x-1/2 w-64">
                          <AnimatePresence>
                            {recentActions.map((actionItem, idx) => (
                              <motion.div
                                key={`${actionItem.player}-${idx}`}
                                initial={{ opacity: 0, y: 20, scale: 0.8 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: -10, scale: 0.8 }}
                                className="mb-2"
                              >
                                <div className="bg-gradient-to-r from-blue-600 to-blue-700 text-white px-4 py-2 rounded-full shadow-lg border-2 border-blue-400 text-center">
                                  <span className="font-bold text-sm">
                                    {actionItem.player === 0 ? 'You' : `P${actionItem.player}`}
                                  </span>
                                  <span className="mx-1">•</span>
                                  <span className="uppercase text-xs font-black tracking-wider">
                                    {actionItem.action}
                                  </span>
                                  {actionItem.amount !== undefined && actionItem.amount > 0 && (
                                    <span className="ml-1 font-bold text-sm">
                                      ${actionItem.amount}
                                    </span>
                                  )}
                                </div>
                              </motion.div>
                            ))}
                          </AnimatePresence>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Players Around Table - All 5 positions */}
              {Array.from({ length: 8 }).map((_, index) => {
                const position = getPlayerPosition(index);
                const isActivePlayer = index < gameState.numPlayers;
                const isCurrentPlayer = index === gameState.currentPlayer;
                const isUser = index === 0;
                const isFolded = gameState.foldedPlayers?.includes(index);
                const isDealer = gameState.dealerButton === index;

                if (!isActivePlayer) {
                  // Empty seat placeholder
                  return (
                    <motion.div
                      key={index}
                      style={position}
                      className="absolute z-20"
                      initial={{ opacity: 0, scale: 0 }}
                      animate={{ opacity: 0.3, scale: 1 }}
                      transition={{ delay: index * 0.1 }}
                    >
                      <div className="relative flex flex-col items-center">
                        {/* Empty Seat Circle */}
                        <div className="relative w-20 h-20 rounded-full shadow-lg border-2 border-dashed border-gray-500 bg-gray-800/30 overflow-hidden">
                          <div className="w-full h-full flex items-center justify-center text-2xl">
                            <span className="text-gray-600">—</span>
                          </div>
                          <div className="absolute bottom-0 left-0 right-0 text-center py-0.5 text-[10px] font-bold uppercase tracking-wider bg-gray-700 text-gray-400">
                            Empty
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                }

                return (
                  <motion.div
                    key={index}
                    style={position}
                    className="absolute z-20"
                    initial={{ opacity: 0, scale: 0 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: index * 0.1 }}
                  >
                    <div className="relative flex flex-col items-center">
                      {/* Turn Indicator Above Player */}
                      <AnimatePresence>
                        {isCurrentPlayer && (
                          <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                            className="mb-2"
                          >
                            <motion.div
                              animate={{ y: [0, -8, 0] }}
                              transition={{ duration: 1, repeat: Infinity }}
                              className="text-4xl filter drop-shadow-lg"
                            >
                              👇
                            </motion.div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Dealer Button Badge */}
                      {isDealer && (
                        <div className="absolute -top-6 bg-blue-500 text-white rounded-full w-8 h-8 flex items-center justify-center font-black text-xs border-2 border-white shadow-lg">
                          D
                        </div>
                      )}

                      {/* Player Avatar Circle */}
                      <motion.div
                        animate={isCurrentPlayer && !isFolded ? {
                          boxShadow: [
                            "0 0 0px rgba(0, 0, 0, 0.5)",
                            "0 0 40px rgba(0, 0, 0, 0.8)",
                            "0 0 0px rgba(0, 0, 0, 0.5)",
                          ],
                        } : {}}
                        transition={{ duration: 1.5, repeat: Infinity }}
                        className={`
                          relative w-20 h-20 rounded-full shadow-2xl border-3 overflow-hidden
                          ${isFolded ? "opacity-30 grayscale" : ""}
                          ${isUser
                            ? "bg-black border-white"
                            : "bg-white border-black"
                          }
                          ${isCurrentPlayer && !isFolded ? "ring-4 ring-gray-400 ring-offset-2 ring-offset-transparent" : ""}
                        `}
                      >
                        {/* Folded Overlay */}
                        {isFolded && (
                          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                            <span className="text-white font-black text-xs">FOLD</span>
                          </div>
                        )}

                        {/* Player Avatar Placeholder */}
                        <div className={`w-full h-full flex items-center justify-center text-2xl font-black ${isUser ? 'text-white' : 'text-black'}`}>
                          {isUser ? '👤' : '🤖'}
                        </div>

                        {/* Player Name Badge */}
                        <div className={`
                          absolute bottom-0 left-0 right-0 text-center py-0.5 text-[10px] font-bold uppercase tracking-wider
                          ${isUser ? 'bg-white text-black' : 'bg-black text-white'}
                        `}>
                          {isUser ? "You" : `P${index}`}
                        </div>
                      </motion.div>

                      {/* Player Stack Display */}
                      <div className="mt-1 text-center">
                        <div className="text-white text-xs font-bold">
                          ${gameState.playerStacks[index] || 0}
                        </div>
                        {gameState.playerBets && gameState.playerBets[index] > 0 && (
                          <motion.div
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            className="mt-1 bg-blue-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full border border-blue-400"
                          >
                            Bet: ${gameState.playerBets[index]}
                          </motion.div>
                        )}
                      </div>

                      {/* User's Parsed Cards Display */}
                      {isUser && gameState.parsedCards && gameState.parsedCards.cards.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="mt-2 bg-white border-2 border-black shadow-lg px-3 py-2"
                        >
                          <div className="flex gap-1.5 items-center justify-center">
                            {gameState.parsedCards.cards.map((card, idx) => (
                              <div
                                key={idx}
                                className="text-center"
                              >
                                <div className="text-lg font-black text-black">
                                  {card.rank}
                                </div>
                                <div className={`text-xl ${getSuitColor(card.suit)}`}>
                                  {getSuitSymbol(card.suit)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {/* Control Panel */}
            <motion.div
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="w-full max-w-4xl mt-6"
            >
              <div className="bg-white shadow-2xl p-6 border-4 border-black">
                <AnimatePresence>
                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="mb-6 p-4 bg-blue-600 text-white border-2 border-blue-700 shadow-lg"
                    >
                      {error}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Action Buttons */}
                {!gameState.isUserTurn ? (
                  <div>
                    <p className="text-center text-gray-600 mb-4 uppercase tracking-wider text-xs">
                      Record Player {gameState.currentPlayer}&apos;s Action
                    </p>

                    <div className="grid grid-cols-5 gap-3">
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => recordAction("call", gameState.currentPlayer)}
                        disabled={loading}
                        className="py-4 bg-blue-600 text-white font-black text-sm uppercase tracking-widest hover:bg-blue-700 disabled:opacity-50 transition-all border-2 border-blue-700 shadow-lg"
                      >
                        Call
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => recordAction("check", gameState.currentPlayer)}
                        disabled={loading}
                        className="py-4 bg-white text-blue-900 border-2 border-blue-600 font-black text-sm uppercase tracking-widest hover:bg-blue-50 disabled:opacity-50 transition-all shadow-lg"
                      >
                        Check
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => recordAction("fold", gameState.currentPlayer)}
                        disabled={loading}
                        className="py-4 bg-gray-300 text-gray-800 border-2 border-gray-400 font-black text-sm uppercase tracking-widest hover:bg-gray-400 disabled:opacity-50 transition-all shadow-lg"
                      >
                        Fold
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          const amount = prompt("Raise amount:");
                          if (amount) recordAction("raise", gameState.currentPlayer, parseFloat(amount));
                        }}
                        disabled={loading}
                        className="py-4 bg-indigo-700 text-white border-2 border-indigo-800 font-black text-sm uppercase tracking-widest hover:bg-indigo-800 disabled:opacity-50 transition-all shadow-lg"
                      >
                        Raise
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => recordAction("all-in", gameState.currentPlayer)}
                        disabled={loading}
                        className="py-4 bg-red-600 text-white border-2 border-red-700 font-black text-sm uppercase tracking-widest hover:bg-red-700 disabled:opacity-50 transition-all shadow-lg"
                      >
                        All In
                      </motion.button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <p className="text-center text-black mb-4 uppercase tracking-wider text-xl font-bold">
                      Your Turn
                    </p>

                    {(!aiDecision || aiDecision.action === "all-in") && (
                      <div className="text-center">
                        <motion.button
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={getAiDecision}
                          disabled={loading}
                          className="py-5 px-12 bg-blue-600 text-white font-black uppercase tracking-widest hover:bg-blue-700 disabled:opacity-50 transition-all shadow-2xl border-2 border-blue-700"
                        >
                          {loading ? "Analyzing..." : "Get AI Decision"}
                        </motion.button>
                      </div>
                    )}

                    {aiDecision && (
                      <div className="grid grid-cols-5 gap-3 mt-10">
                        {/* Call Button */}
                        <div className="relative">
                          {aiDecision.action === "call" && (
                            <motion.div
                              initial={{ opacity: 0, y: -10 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-gradient-to-r from-blue-500 to-blue-600 text-white px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap shadow-lg shadow-blue-500/50 flex items-center gap-1 z-10"
                            >
                              <span className="text-sm inline-block animate-[sparkle_2s_ease-in-out_infinite]">✨</span>
                              AI suggests
                            </motion.div>
                          )}
                          <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => {
                              recordAction("call", 0);
                              setAiDecision(null);
                            }}
                            disabled={loading}
                            className={`w-full py-4 text-white font-black text-sm uppercase tracking-widest disabled:opacity-50 transition-all border-2 shadow-lg ${aiDecision.action === "call"
                              ? "bg-blue-600 border-blue-400 animate-pulse ring-4 ring-blue-400 ring-opacity-70 shadow-2xl shadow-blue-500/50"
                              : "bg-blue-600 border-blue-700 hover:bg-blue-700"
                              }`}
                          >
                            Call
                          </motion.button>
                        </div>

                        {/* Check Button */}
                        <div className="relative">
                          {aiDecision.action === "check" && (
                            <motion.div
                              initial={{ opacity: 0, y: -10 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="absolute animate-pulse -top-9 left-1/2 transform -translate-x-1/2 bg-gradient-to-r from-blue-500 to-blue-600 text-white px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap shadow-lg shadow-blue-500/50 flex items-center gap-1 z-10"
                            >
                              <span className="text-sm inline-block">✨</span>
                              AI suggests
                            </motion.div>
                          )}
                          <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => {
                              recordAction("check", 0);
                              setAiDecision(null);
                            }}
                            disabled={loading}
                            className={`w-full py-4 border-2 font-black text-sm uppercase tracking-widest disabled:opacity-50 transition-all shadow-lg ${aiDecision.action === "check"
                              ? "bg-white text-blue-900 border-blue-500 animate-pulse ring-4 ring-blue-400 ring-opacity-70 shadow-2xl shadow-blue-500/50"
                              : "bg-white text-blue-900 border-blue-600 hover:bg-blue-50"
                              }`}
                          >
                            Check
                          </motion.button>
                        </div>

                        {/* Fold Button */}
                        <div className="relative">
                          {aiDecision.action === "fold" && (
                            <motion.div
                              initial={{ opacity: 0, y: -10 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-gradient-to-r from-blue-500 to-blue-600 text-white px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap shadow-lg shadow-blue-500/50 flex items-center gap-1 z-10"
                            >
                              <span className="text-sm inline-block animate-[sparkle_2s_ease-in-out_infinite]">✨</span>
                              AI suggests
                            </motion.div>
                          )}
                          <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => {
                              recordAction("fold", 0);
                              setAiDecision(null);
                            }}
                            disabled={loading}
                            className={`w-full py-4 border-2 font-black text-sm uppercase tracking-widest disabled:opacity-50 transition-all shadow-lg ${aiDecision.action === "fold"
                              ? "bg-gray-300 text-gray-800 border-gray-500 animate-pulse ring-4 ring-blue-400 ring-opacity-70 shadow-2xl shadow-blue-500/50"
                              : "bg-gray-300 text-gray-800 border-gray-400 hover:bg-gray-400"
                              }`}
                          >
                            Fold
                          </motion.button>
                        </div>

                        {/* Raise Button */}
                        <div className="relative">
                          {aiDecision.action === "raise" && (
                            <motion.div
                              initial={{ opacity: 0, y: -10 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-gradient-to-r from-blue-500 to-blue-600 text-white px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap shadow-lg shadow-blue-500/50 flex items-center gap-1 z-10"
                            >
                              <span className="text-sm inline-block animate-[sparkle_2s_ease-in-out_infinite]">✨</span>
                              AI suggests
                            </motion.div>
                          )}
                          <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => {
                              const amount = aiDecision.action === "raise" && aiDecision.amount
                                ? aiDecision.amount.toString()
                                : "";
                              const raiseAmount = prompt("Raise amount:", amount);
                              if (raiseAmount) {
                                recordAction("raise", 0, parseFloat(raiseAmount));
                                setAiDecision(null);
                              }
                            }}
                            disabled={loading}
                            className={`w-full py-4 text-white border-2 font-black text-sm uppercase tracking-widest disabled:opacity-50 transition-all shadow-lg ${aiDecision.action === "raise"
                              ? "bg-indigo-700 border-indigo-500 animate-pulse ring-4 ring-blue-400 ring-opacity-70 shadow-2xl shadow-blue-500/50"
                              : "bg-indigo-700 border-indigo-800 hover:bg-indigo-800"
                              }`}
                          >
                            Raise {aiDecision.action === "raise" && aiDecision.amount ? `$${aiDecision.amount}` : ""}
                          </motion.button>
                        </div>

                        {/* All In Button */}
                        <div className="relative">
                          {aiDecision.action === "all-in" && (
                            <motion.div
                              initial={{ opacity: 0, y: -10 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-gradient-to-r from-blue-500 to-blue-600 text-white px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap shadow-lg shadow-blue-500/50 flex items-center gap-1 z-10"
                            >
                              <span className="text-sm inline-block animate-[sparkle_2s_ease-in-out_infinite]">✨</span>
                              AI suggests
                            </motion.div>
                          )}
                          <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => {
                              recordAction("all-in", 0);
                              setAiDecision(null);
                            }}
                            disabled={loading}
                            className={`w-full py-4 text-white border-2 font-black text-sm uppercase tracking-widest disabled:opacity-50 transition-all shadow-lg ${aiDecision.action === "all-in"
                              ? "bg-red-600 border-red-400 animate-pulse ring-4 ring-blue-400 ring-opacity-70 shadow-2xl shadow-blue-500/50"
                              : "bg-red-600 border-red-700 hover:bg-red-700"
                              }`}
                          >
                            All In ${gameState.userStack}
                          </motion.button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Community Cards Upload Button */}
                {gameState.phase !== "preflop" && gameState.phase !== "showdown" && !gameState.hasCommunityCards && (
                  <div className="mt-6 pt-6 border-t-2 border-gray-300 text-center">
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => setShowCommunityUpload(true)}
                      className="py-3 px-8 bg-gray-800 text-white text-sm font-black uppercase tracking-widest hover:bg-gray-900 transition-all border-2 border-black shadow-lg"
                    >
                      Upload {gameState.phase === "flop" ? "Flop" : gameState.phase === "turn" ? "Turn" : "River"} Cards
                    </motion.button>
                  </div>
                )}

                {/* New Game Button */}
                <div className="mt-6 pt-4 border-t-2 border-gray-200 text-center flex gap-6 justify-center">
                  {gameState.phase === "preflop" && (
                    <button
                      onClick={() => setShowCommunityUpload(true)}
                      className="text-gray-600 hover:text-black transition-colors text-xs font-bold uppercase tracking-widest underline"
                    >
                      Upload Flop →
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setStep("setup");
                      setGameState(null);
                      setAiDecision(null);
                      setError("");
                      setSelectedImage(null);
                      setImagePreview(null);
                    }}
                    className="text-gray-600 hover:text-black transition-colors text-xs font-bold uppercase tracking-widest underline"
                  >
                    New Game
                  </button>
                </div>
              </div>
            </motion.div>

            {/* Community Cards Upload Modal */}
            <AnimatePresence>
              {showCommunityUpload && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
                  onClick={() => setShowCommunityUpload(false)}
                >
                  <motion.div
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.9, opacity: 0 }}
                    onClick={(e) => e.stopPropagation()}
                    className="bg-white p-8 shadow-2xl max-w-lg w-full border-4 border-black"
                  >
                    <h2 className="text-3xl font-bold text-black mb-6 text-center tracking-tight">
                      Upload {gameState?.phase === "preflop" ? "Flop" : gameState?.phase === "flop" ? "Turn" : "River"} Cards
                    </h2>

                    <div className="border-2 border-dashed border-gray-400 p-8 text-center bg-gray-50 mb-6">
                      <input
                        ref={communityInputRef}
                        type="file"
                        accept="image/*,.heic,.HEIC"
                        onChange={handleCommunityImageSelect}
                        className="hidden"
                      />

                      {communityPreview ? (
                        <div className="space-y-4">
                          <Image
                            src={communityPreview}
                            alt="Community cards"
                            width={500}
                            height={300}
                            className="max-h-64 mx-auto border border-gray-300 object-contain"
                          />
                          <button
                            onClick={() => communityInputRef.current?.click()}
                            className="text-gray-600 hover:text-black transition-colors text-sm uppercase tracking-wider"
                          >
                            Change
                          </button>
                        </div>
                      ) : (
                        <div
                          onClick={() => communityInputRef.current?.click()}
                          className="cursor-pointer py-8"
                        >
                          <div className="text-6xl mb-4">🃏</div>
                          <p className="text-black font-medium mb-2 uppercase tracking-wide">
                            Upload {gameState?.phase === "preflop" ? "Flop (3 cards)" : gameState?.phase === "flop" ? "Turn (1 card)" : "River (1 card)"}
                          </p>
                          <p className="text-gray-500 text-sm">
                            Click to select image
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex gap-3">
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={uploadCommunityCards}
                        disabled={loading || !communityImage}
                        className="flex-1 py-4 bg-black text-white font-bold uppercase tracking-wider hover:bg-gray-900 disabled:opacity-50 transition-all"
                      >
                        {loading ? "Uploading..." : "Upload"}
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          setShowCommunityUpload(false);
                          setCommunityImage(null);
                          setCommunityPreview(null);
                        }}
                        className="flex-1 py-4 bg-white text-black border-2 border-black font-bold uppercase tracking-wider hover:bg-gray-100 transition-all"
                      >
                        Cancel
                      </motion.button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
