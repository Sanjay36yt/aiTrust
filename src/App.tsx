import React, { useState, useRef } from 'react';
import { GoogleGenAI, Type } from '@google/genai';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShieldCheck, 
  ShieldAlert, 
  ShieldX, 
  Search, 
  AlertTriangle, 
  Info, 
  CheckCircle2, 
  ArrowRight, 
  Loader2, 
  RefreshCw,
  FileText,
  Link as LinkIcon,
  Image as ImageIcon,
  LogOut,
  Upload,
  User,
  Users
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { useAuth } from './lib/auth';
import AuthPage from './lib/AuthPage';
import ColabRoom from './components/ColabRoom';

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

interface AnalysisResult {
  credibilityScore: number;
  verdict: string;
  reasoning: string;
  keyFlags: string[];
  biasAssessment: string;
  suggestedQueries: string[];
}

export default function App() {
  const { user, isLoading: isAuthLoading, logout } = useAuth();
  
  const [activeTab, setActiveTab] = useState<'text' | 'image' | 'colab'>('text');
  
  // Text Analysis State
  const [inputText, setInputText] = useState('');
  const [inputUrl, setInputUrl] = useState('');
  const [inputType, setInputType] = useState<'text' | 'url'>('text');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Image Analysis State
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        setSelectedImage(base64String.split(',')[1]); // Get only the base64 data
        setImageMimeType(file.type);
        setResult(null);
        setError(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAnalyzeText = async () => {
    const contentToAnalyze = inputType === 'text' ? inputText : inputUrl;
    
    if (!contentToAnalyze.trim()) {
      setError('Please enter some text or a URL to analyze.');
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setResult(null);

    try {
      const prompt = `
        You are an expert fact-checker and journalist. Analyze the following ${inputType === 'text' ? 'news article text' : 'news article URL/headline'} for credibility, bias, and potential misinformation.
        
        Content to analyze:
        """
        ${contentToAnalyze}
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
        setResult(parsedResult);
      } else {
        throw new Error("No response generated");
      }
    } catch (err) {
      console.error("Analysis failed:", err);
      setError("Failed to analyze the content. Please try again or check your input.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAnalyzeImage = async () => {
    if (!selectedImage) {
      setError('Please upload an image to analyze.');
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setResult(null);

    try {
      const prompt = `
        You are an expert in digital forensics and AI image detection. Analyze the provided image to determine if it is AI-generated, digitally manipulated, or authentic. Look for artifacts, inconsistencies, lighting issues, unnatural patterns, or deepfake indicators.
        
        Provide a detailed analysis in JSON format.
      `;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-pro-preview',
        contents: {
          parts: [
            { text: prompt },
            { inlineData: { data: selectedImage, mimeType: imageMimeType } }
          ]
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              credibilityScore: { type: Type.NUMBER, description: "0 to 100 score of authenticity (100 is definitely authentic, 0 is definitely AI-generated or fake)" },
              verdict: { type: Type.STRING, description: "Short verdict: 'Authentic', 'Likely AI-Generated', 'Manipulated', etc." },
              reasoning: { type: Type.STRING, description: "Detailed explanation of the visual analysis, why it received this score" },
              keyFlags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "List of specific visual red flags (e.g., weird fingers, inconsistent lighting, background artifacts)"
              },
              biasAssessment: { type: Type.STRING, description: "Assessment of the image's context or potential intent to mislead" },
              suggestedQueries: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Suggested reverse image search queries or context checks"
              }
            },
            required: ["credibilityScore", "verdict", "reasoning", "keyFlags", "biasAssessment", "suggestedQueries"]
          }
        }
      });

      if (response.text) {
        const parsedResult = JSON.parse(response.text) as AnalysisResult;
        setResult(parsedResult);
      } else {
        throw new Error("No response generated");
      }
    } catch (err) {
      console.error("Image Analysis failed:", err);
      setError("Failed to analyze the image. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-emerald-500';
    if (score >= 50) return 'text-amber-500';
    return 'text-rose-500';
  };

  const getProgressColor = (score: number) => {
    if (score >= 80) return 'bg-emerald-500';
    if (score >= 50) return 'bg-amber-500';
    return 'bg-rose-500';
  };

  const getScoreIcon = (score: number) => {
    if (score >= 80) return <ShieldCheck className="w-12 h-12 text-emerald-500" />;
    if (score >= 50) return <ShieldAlert className="w-12 h-12 text-amber-500" />;
    return <ShieldX className="w-12 h-12 text-rose-500" />;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-indigo-100 selection:text-indigo-900">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-indigo-600 p-1.5 rounded-lg">
              <Search className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">TruthLens</h1>
            <Badge variant="secondary" className="ml-2 font-medium hidden sm:inline-flex">
              AI-Powered Detection
            </Badge>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-sm text-slate-600 font-medium">
              <User className="w-4 h-4" />
              {user.name}
            </div>
            <Button variant="ghost" size="sm" onClick={logout} className="text-slate-500 hover:text-slate-900">
              <LogOut className="w-4 h-4 mr-2" />
              Logout
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Intro Section */}
        <div className="text-center max-w-2xl mx-auto space-y-4">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            Verify content before you share.
          </h2>
          <p className="text-lg text-slate-600">
            Analyze text for misinformation or upload images to detect AI generation and digital manipulation.
          </p>
        </div>

        {/* Main Tabs */}
        <div className="flex justify-center mb-8">
          <div className="bg-slate-200/50 p-1 rounded-xl inline-flex flex-wrap justify-center gap-1">
            <button
              onClick={() => { setActiveTab('text'); setResult(null); setError(null); }}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'text' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              Text & News Analysis
            </button>
            <button
              onClick={() => { setActiveTab('image'); setResult(null); setError(null); }}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'image' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              AI Image Detection
            </button>
            <button
              onClick={() => { setActiveTab('colab'); setResult(null); setError(null); }}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'colab' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4" />
              Colab Room
            </button>
          </div>
        </div>

        {activeTab === 'colab' ? (
          <ColabRoom />
        ) : (
          <>
            {/* Input Section */}
            <Card className="shadow-sm border-slate-200 overflow-hidden">
              {activeTab === 'text' ? (
            <Tabs value={inputType} onValueChange={(v) => setInputType(v as 'text' | 'url')} className="w-full">
              <div className="bg-slate-100/50 border-b border-slate-200 px-4 py-2">
                <TabsList className="grid w-full max-w-md grid-cols-2">
                  <TabsTrigger value="text" className="flex items-center gap-2">
                    <FileText className="w-4 h-4" />
                    Paste Text
                  </TabsTrigger>
                  <TabsTrigger value="url" className="flex items-center gap-2">
                    <LinkIcon className="w-4 h-4" />
                    Article URL
                  </TabsTrigger>
                </TabsList>
              </div>
              
              <CardContent className="p-6">
                <TabsContent value="text" className="mt-0 outline-none">
                  <Textarea 
                    placeholder="Paste the news article text, headline, or social media post here..." 
                    className="min-h-[200px] text-base resize-y p-4 bg-white border-slate-200 focus-visible:ring-indigo-500"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                  />
                </TabsContent>
                <TabsContent value="url" className="mt-0 outline-none">
                  <div className="space-y-4">
                    <Input 
                      type="url" 
                      placeholder="https://example.com/news-article" 
                      className="text-base p-4 h-14 bg-white border-slate-200 focus-visible:ring-indigo-500"
                      value={inputUrl}
                      onChange={(e) => setInputUrl(e.target.value)}
                    />
                    <Alert className="bg-indigo-50 text-indigo-900 border-indigo-100">
                      <Info className="h-4 w-4 text-indigo-600" />
                      <AlertTitle>Note on URLs</AlertTitle>
                      <AlertDescription className="text-indigo-800/80">
                        The AI will attempt to analyze the URL structure and any recognizable headline from it. For best results, pasting the full article text is recommended.
                      </AlertDescription>
                    </Alert>
                  </div>
                </TabsContent>
              </CardContent>
              
              <CardFooter className="bg-slate-50 border-t border-slate-100 p-4 flex justify-end">
                <Button 
                  onClick={handleAnalyzeText} 
                  disabled={isAnalyzing || (inputType === 'text' ? !inputText.trim() : !inputUrl.trim())}
                  size="lg"
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-8 shadow-sm"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      Analyzing Content...
                    </>
                  ) : (
                    <>
                      Analyze Text
                      <ArrowRight className="ml-2 h-5 w-5" />
                    </>
                  )}
                </Button>
              </CardFooter>
            </Tabs>
          ) : (
            <div className="w-full">
              <CardContent className="p-6">
                <div 
                  className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
                    selectedImage ? 'border-indigo-300 bg-indigo-50/50' : 'border-slate-300 hover:border-indigo-400 bg-slate-50'
                  }`}
                >
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    ref={fileInputRef}
                    onChange={handleImageUpload}
                  />
                  
                  {selectedImage ? (
                    <div className="space-y-4">
                      <div className="relative w-full max-w-md mx-auto aspect-video rounded-lg overflow-hidden border border-slate-200 shadow-sm">
                        <img 
                          src={`data:${imageMimeType};base64,${selectedImage}`} 
                          alt="Uploaded for analysis" 
                          className="w-full h-full object-contain bg-black/5"
                        />
                      </div>
                      <Button 
                        variant="outline" 
                        onClick={() => fileInputRef.current?.click()}
                        className="mt-4"
                      >
                        <RefreshCw className="w-4 h-4 mr-2" />
                        Choose Different Image
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12 space-y-4">
                      <div className="bg-indigo-100 p-4 rounded-full">
                        <Upload className="w-8 h-8 text-indigo-600" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-lg font-semibold text-slate-900">Upload an image to verify</h3>
                        <p className="text-sm text-slate-500">Supports JPG, PNG, WEBP</p>
                      </div>
                      <Button 
                        onClick={() => fileInputRef.current?.click()}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white mt-4"
                      >
                        Select Image
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
              <CardFooter className="bg-slate-50 border-t border-slate-100 p-4 flex justify-end">
                <Button 
                  onClick={handleAnalyzeImage} 
                  disabled={isAnalyzing || !selectedImage}
                  size="lg"
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-8 shadow-sm"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      Analyzing Image...
                    </>
                  ) : (
                    <>
                      Analyze Image
                      <ArrowRight className="ml-2 h-5 w-5" />
                    </>
                  )}
                </Button>
              </CardFooter>
            </div>
          )}

          {error && (
            <div className="p-6 pt-0">
              <motion.div 
                initial={{ opacity: 0, y: -10 }} 
                animate={{ opacity: 1, y: 0 }}
              >
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Error</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              </motion.div>
            </div>
          )}
        </Card>

        {/* Results Section */}
        <AnimatePresence mode="wait">
          {result && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.4, ease: "easeOut" }}
              className="space-y-6"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Score Card */}
                <Card className="md:col-span-1 shadow-sm border-slate-200 flex flex-col items-center justify-center p-6 text-center">
                  <div className="mb-4">
                    {getScoreIcon(result.credibilityScore)}
                  </div>
                  <h3 className="text-5xl font-black tracking-tighter mb-2">
                    <span className={getScoreColor(result.credibilityScore)}>
                      {result.credibilityScore}
                    </span>
                    <span className="text-slate-300 text-3xl">/100</span>
                  </h3>
                  <Badge 
                    variant="outline" 
                    className={`text-sm px-3 py-1 uppercase tracking-wider font-bold border-2 ${
                      result.credibilityScore >= 80 ? 'border-emerald-200 text-emerald-700 bg-emerald-50' : 
                      result.credibilityScore >= 50 ? 'border-amber-200 text-amber-700 bg-amber-50' : 
                      'border-rose-200 text-rose-700 bg-rose-50'
                    }`}
                  >
                    {result.verdict}
                  </Badge>
                  
                  <div className="w-full mt-8 space-y-2">
                    <div className="flex justify-between text-xs font-medium text-slate-500 uppercase tracking-wider">
                      <span>{activeTab === 'image' ? 'Fake/AI' : 'Fake'}</span>
                      <span>Authentic</span>
                    </div>
                    <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${result.credibilityScore}%` }}
                        transition={{ duration: 1, ease: "easeOut" }}
                        className={`h-full ${getProgressColor(result.credibilityScore)}`}
                      />
                    </div>
                  </div>
                </Card>

                {/* Reasoning Card */}
                <Card className="md:col-span-2 shadow-sm border-slate-200">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-xl flex items-center gap-2">
                      <Info className="w-5 h-5 text-indigo-500" />
                      Analysis Reasoning
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-slate-700 leading-relaxed text-lg">
                      {result.reasoning}
                    </p>
                    
                    <Separator className="my-6" />
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div>
                        <h4 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-500" />
                          Key Indicators
                        </h4>
                        <ul className="space-y-2">
                          {result.keyFlags.map((flag, idx) => (
                            <li key={idx} className="flex items-start gap-2 text-sm text-slate-600">
                              <div className="mt-1 min-w-[6px] h-[6px] rounded-full bg-slate-300" />
                              <span>{flag}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      
                      <div>
                        <h4 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
                          <Search className="w-4 h-4 text-indigo-500" />
                          {activeTab === 'image' ? 'Context Assessment' : 'Bias Assessment'}
                        </h4>
                        <div className="bg-slate-50 p-4 rounded-lg border border-slate-100 text-sm text-slate-700">
                          {result.biasAssessment}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Next Steps / Verification */}
              <Card className="shadow-sm border-slate-200 bg-indigo-900 text-white overflow-hidden relative">
                <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-800 rounded-full blur-3xl opacity-50 -mr-20 -mt-20 pointer-events-none" />
                <CardHeader>
                  <CardTitle className="text-xl flex items-center gap-2 text-white">
                    <CheckCircle2 className="w-5 h-5 text-indigo-300" />
                    Verify For Yourself
                  </CardTitle>
                  <CardDescription className="text-indigo-200">
                    Don't just take our word for it. Use these suggested search queries to fact-check the claims.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-3">
                    {result.suggestedQueries.map((query, idx) => (
                      <a 
                        key={idx}
                        href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 bg-indigo-800 hover:bg-indigo-700 border border-indigo-700 transition-colors px-4 py-2 rounded-full text-sm font-medium text-indigo-50"
                      >
                        <Search className="w-3.5 h-3.5 text-indigo-300" />
                        {query}
                      </a>
                    ))}
                  </div>
                </CardContent>
              </Card>
              
              <div className="flex justify-center pt-4">
                <Button 
                  variant="ghost" 
                  onClick={() => {
                    setResult(null);
                    if (activeTab === 'text') {
                      setInputText('');
                      setInputUrl('');
                    } else {
                      setSelectedImage(null);
                    }
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-slate-500 hover:text-slate-800"
                >
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Analyze Another {activeTab === 'text' ? 'Article' : 'Image'}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        </>
        )}
      </main>
    </div>
  );
}

