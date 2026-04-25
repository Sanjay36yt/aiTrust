import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../lib/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Users, Send, MessageSquare, Link as LinkIcon, FileText, ImageIcon, Loader2, Share2, AlertTriangle } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { GoogleGenAI, Type } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

interface Message {
  id: string;
  text: string;
  user: { id: string; name: string };
  timestamp: string;
}

interface AnalysisResult {
  credibilityScore: number;
  verdict: string;
  reasoning: string;
  keyFlags: string[];
  biasAssessment: string;
  suggestedQueries: string[];
}

interface SharedAnalysis {
  analysisData: AnalysisResult;
  user: { id: string; name: string };
  timestamp: string;
}

export default function ColabRoom() {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [roomId, setRoomId] = useState('');
  const [isInRoom, setIsInRoom] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [activeUsers, setActiveUsers] = useState<{id: string, name: string}[]>([]);
  const [sharedAnalysis, setSharedAnalysis] = useState<SharedAnalysis | null>(null);
  
  // Analysis State
  const [inputText, setInputText] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  useEffect(() => {
    // Connect to the socket server
    const newSocket = io(window.location.origin);
    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!socket) return;

    socket.on('user-joined', (data) => {
      setActiveUsers((prev) => {
        if (!prev.find(u => u.id === data.user.id)) {
          return [...prev, data.user];
        }
        return prev;
      });
      setMessages((prev) => [...prev, {
        id: Date.now().toString(),
        text: `${data.user.name} joined the room`,
        user: { id: 'system', name: 'System' },
        timestamp: new Date().toISOString()
      }]);
    });

    socket.on('new-message', (message: Message) => {
      setMessages((prev) => [...prev, message]);
    });

    socket.on('new-analysis', (data: SharedAnalysis) => {
      setSharedAnalysis(data);
      setMessages((prev) => [...prev, {
        id: Date.now().toString(),
        text: `${data.user.name} shared a new analysis result.`,
        user: { id: 'system', name: 'System' },
        timestamp: new Date().toISOString()
      }]);
    });

    return () => {
      socket.off('user-joined');
      socket.off('new-message');
      socket.off('new-analysis');
    };
  }, [socket]);

  const joinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId.trim() || !socket || !user) return;
    
    socket.emit('join-room', { roomId, user: { id: user.id, name: user.name } });
    setIsInRoom(true);
    setActiveUsers([{ id: user.id.toString(), name: user.name }]);
  };

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !socket || !user) return;

    socket.emit('send-message', { 
      roomId, 
      message: newMessage, 
      user: { id: user.id, name: user.name } 
    });
    setNewMessage('');
  };

  const handleAnalyzeAndShare = async () => {
    if (!inputText.trim() || !socket || !user) return;

    setIsAnalyzing(true);
    setError(null);

    try {
      const prompt = `
        You are an expert fact-checker and journalist. Analyze the following text or URL for credibility, bias, and potential misinformation.
        
        Content to analyze:
        """
        ${inputText}
        """
        
        Provide a detailed analysis in JSON format.
      `;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-pro-preview',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              credibilityScore: { type: Type.NUMBER, description: "0 to 100 score of credibility (100 is highly credible, 0 is completely fake)" },
              verdict: { type: Type.STRING, description: "Short verdict: 'Highly Credible', 'Mixed/Unverified', 'Likely Fake', etc." },
              reasoning: { type: Type.STRING, description: "Detailed explanation of the analysis, why it received this score" },
              keyFlags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "List of specific red flags (e.g., sensationalism, lack of sources) or positive indicators"
              },
              biasAssessment: { type: Type.STRING, description: "Assessment of political, emotional, or commercial bias" },
              suggestedQueries: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Suggested Google search queries to verify the claims made in the text"
              }
            },
            required: ["credibilityScore", "verdict", "reasoning", "keyFlags", "biasAssessment", "suggestedQueries"]
          }
        }
      });

      if (response.text) {
        const parsedResult = JSON.parse(response.text) as AnalysisResult;
        socket.emit('share-analysis', { 
          roomId, 
          analysisData: parsedResult, 
          user: { id: user.id, name: user.name } 
        });
        setInputText('');
      } else {
        throw new Error("No response generated");
      }
    } catch (err) {
      console.error("Analysis failed:", err);
      setError("Failed to analyze the content. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  if (!isInRoom) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="w-full max-w-md shadow-sm border-slate-200">
          <CardHeader className="text-center pb-2">
            <div className="mx-auto bg-indigo-100 w-12 h-12 rounded-full flex items-center justify-center mb-4">
              <Users className="w-6 h-6 text-indigo-600" />
            </div>
            <CardTitle className="text-2xl font-bold">Colab Investigation</CardTitle>
            <p className="text-slate-500 text-sm mt-2">Join a room to analyze content with your team in real-time.</p>
          </CardHeader>
          <CardContent>
            <form onSubmit={joinRoom} className="space-y-4">
              <div className="space-y-2">
                <Input
                  placeholder="Enter Room ID (e.g., team-alpha)"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  className="h-12 text-center text-lg font-medium"
                />
              </div>
              <Button type="submit" className="w-full h-12 bg-indigo-600 hover:bg-indigo-700 text-white" disabled={!roomId.trim()}>
                Join Room
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-[calc(100vh-12rem)] min-h-[600px]">
      {/* Left Column: Shared Workspace & Analysis */}
      <div className="lg:col-span-2 flex flex-col space-y-4 h-full">
        <Card className="flex-1 flex flex-col shadow-sm border-slate-200 overflow-hidden">
          <CardHeader className="bg-slate-50 border-b border-slate-100 py-3 px-4 flex flex-row items-center justify-between">
            <CardTitle className="text-lg flex items-center gap-2">
              <Share2 className="w-5 h-5 text-indigo-600" />
              Shared Investigation
            </CardTitle>
            <Badge variant="outline" className="bg-white">Room: {roomId}</Badge>
          </CardHeader>
          
          <CardContent className="flex-1 overflow-y-auto p-4 bg-slate-50/50">
            {sharedAnalysis ? (
              <AnimatePresence mode="wait">
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-500">
                      Analyzed by <span className="font-semibold text-slate-700">{sharedAnalysis.user.name}</span>
                    </span>
                    <span className="text-xs text-slate-400">
                      {new Date(sharedAnalysis.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-2xl font-bold text-slate-900">
                        Score: <span className={sharedAnalysis.analysisData.credibilityScore >= 80 ? 'text-emerald-600' : sharedAnalysis.analysisData.credibilityScore >= 50 ? 'text-amber-600' : 'text-rose-600'}>
                          {sharedAnalysis.analysisData.credibilityScore}/100
                        </span>
                      </h3>
                      <Badge variant="outline" className="uppercase tracking-wider font-bold">
                        {sharedAnalysis.analysisData.verdict}
                      </Badge>
                    </div>
                    
                    <p className="text-slate-700 mb-4">{sharedAnalysis.analysisData.reasoning}</p>
                    
                    <div className="bg-slate-50 p-4 rounded-lg border border-slate-100 mb-4">
                      <h4 className="font-semibold text-slate-900 mb-2 text-sm">Key Flags</h4>
                      <ul className="space-y-1">
                        {sharedAnalysis.analysisData.keyFlags.map((flag, i) => (
                          <li key={i} className="text-sm text-slate-600 flex items-start gap-2">
                            <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                            {flag}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-4">
                <FileText className="w-12 h-12 opacity-20" />
                <p>No analysis shared yet. Paste text below to start.</p>
              </div>
            )}
          </CardContent>
          
          <div className="p-4 bg-white border-t border-slate-200">
            {error && (
              <div className="mb-3 text-sm text-rose-600 flex items-center gap-1">
                <AlertTriangle className="w-4 h-4" /> {error}
              </div>
            )}
            <div className="flex gap-2">
              <Textarea 
                placeholder="Paste news text or URL to analyze with the team..."
                className="resize-none h-12 min-h-[3rem] py-3"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleAnalyzeAndShare();
                  }
                }}
              />
              <Button 
                onClick={handleAnalyzeAndShare} 
                disabled={isAnalyzing || !inputText.trim()}
                className="h-12 px-6 bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
              >
                {isAnalyzing ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Analyze & Share'}
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Right Column: Chat & Users */}
      <div className="flex flex-col h-full space-y-4">
        <Card className="flex-1 flex flex-col shadow-sm border-slate-200 overflow-hidden">
          <CardHeader className="bg-slate-50 border-b border-slate-100 py-3 px-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-indigo-600" />
              Team Chat
            </CardTitle>
          </CardHeader>
          
          <CardContent className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((msg) => (
              <div 
                key={msg.id} 
                className={`flex flex-col ${msg.user.id === 'system' ? 'items-center' : msg.user.id === user?.id.toString() ? 'items-end' : 'items-start'}`}
              >
                {msg.user.id === 'system' ? (
                  <span className="text-xs text-slate-400 bg-slate-100 px-2 py-1 rounded-full my-2">
                    {msg.text}
                  </span>
                ) : (
                  <div className={`max-w-[85%] ${msg.user.id === user?.id.toString() ? 'items-end' : 'items-start'}`}>
                    <span className="text-xs text-slate-500 mb-1 block px-1">
                      {msg.user.id === user?.id.toString() ? 'You' : msg.user.name}
                    </span>
                    <div 
                      className={`px-4 py-2 rounded-2xl ${
                        msg.user.id === user?.id.toString() 
                          ? 'bg-indigo-600 text-white rounded-tr-sm' 
                          : 'bg-slate-100 text-slate-800 rounded-tl-sm'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                )}
              </div>
            ))}
            <div ref={messagesEndRef} />
          </CardContent>
          
          <div className="p-3 bg-white border-t border-slate-200">
            <form onSubmit={sendMessage} className="flex gap-2">
              <Input 
                placeholder="Type a message..." 
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" size="icon" disabled={!newMessage.trim()} className="bg-indigo-600 hover:bg-indigo-700 shrink-0">
                <Send className="w-4 h-4" />
              </Button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}
