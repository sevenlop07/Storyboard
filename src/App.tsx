import React, { useState, useCallback, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import { 
  Upload, 
  Image as ImageIcon, 
  X, 
  RefreshCw, 
  Languages, 
  LayoutGrid, 
  Camera,
  ChevronRight,
  Loader2,
  Copy,
  Check
} from 'lucide-react';
import { GoogleGenAI } from "@google/genai";
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { motion, AnimatePresence } from 'motion/react';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Constants & Types ---

const SHOT_SIZES = [
  { id: 'ews', label: 'Extreme Wide Shot', labelVi: 'Toàn cảnh rộng' },
  { id: 'ws', label: 'Wide Shot', labelVi: 'Toàn cảnh' },
  { id: 'mws', label: 'Medium Wide Shot', labelVi: 'Trung cảnh rộng' },
  { id: 'ms', label: 'Medium Shot', labelVi: 'Trung cảnh' },
  { id: 'mcu', label: 'Medium Close-Up', labelVi: 'Trung cảnh cận' },
  { id: 'cu', label: 'Close-Up', labelVi: 'Cận cảnh' },
  { id: 'ecu', label: 'Extreme Close-Up', labelVi: 'Đặc tả cực cận' },
  { id: 'low', label: 'Low Angle', labelVi: 'Góc thấp' },
  { id: 'high', label: 'High Angle', labelVi: 'Góc cao' },
  { id: 'birds', label: 'Bird\'s Eye View', labelVi: 'Góc nhìn từ trên cao' },
  { id: 'dutch', label: 'Dutch Angle', labelVi: 'Góc nghiêng' },
  { id: 'ots', label: 'Over the Shoulder', labelVi: 'Góc qua vai' },
  { id: 'pov', label: 'Point of View', labelVi: 'Góc nhìn thứ nhất' },
  { id: 'worm', label: 'Worm\'s Eye View', labelVi: 'Góc nhìn từ dưới lên' },
  { id: 'two', label: 'Two Shot', labelVi: 'Cảnh hai người' },
];

const CINEMATIC_PRESETS = [
  {
    name: 'Classic Narrative',
    sequence: ['ews', 'ws', 'ms', 'mcu', 'cu', 'ecu', 'low', 'high', 'ms']
  },
  {
    name: 'Action Sequence',
    sequence: ['ws', 'ms', 'mcu', 'cu', 'ecu', 'pov', 'low', 'dutch', 'ws']
  },
  {
    name: 'Dialogue Scene',
    sequence: ['ms', 'two', 'ots', 'mcu', 'cu', 'ots', 'mcu', 'cu', 'ms']
  },
  {
    name: 'Suspense/Thriller',
    sequence: ['ews', 'high', 'ms', 'cu', 'ecu', 'dutch', 'pov', 'worm', 'ecu']
  }
];

interface Scene {
  id: number;
  shotSize: string;
  description: string;
}

interface GeneratedPrompts {
  en: string;
  cn: string;
  videoPromptsEn: string[];
  videoPromptsCn: string[];
}

// --- Components ---

export default function App() {
  const [images, setImages] = useState<{ file: File; preview: string; base64: string }[]>([]);
  const [context, setContext] = useState<string>('');
  const [storyline, setStoryline] = useState<string>('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [scenes, setScenes] = useState<Scene[]>(
    CINEMATIC_PRESETS[0].sequence.map((shot, i) => ({ id: i + 1, shotSize: shot, description: '' }))
  );
  const [generatedPrompts, setGeneratedPrompts] = useState<GeneratedPrompts | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [language, setLanguage] = useState<'en' | 'cn'>('en');
  const [outputMode, setOutputMode] = useState<'grid' | 'video'>('grid');
  const [copied, setCopied] = useState(false);

  // --- Image Handling ---

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const newImages = await Promise.all(
      acceptedFiles.map(async (file) => {
        const base64 = await fileToBase64(file);
        return {
          file,
          preview: URL.createObjectURL(file),
          base64: base64.split(',')[1], // Remove prefix
        };
      })
    );
    setImages((prev) => [...prev, ...newImages]);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': [] },
    maxFiles: 5,
  });

  const removeImage = (index: number) => {
    setImages((prev) => {
      const updated = [...prev];
      URL.revokeObjectURL(updated[index].preview);
      updated.splice(index, 1);
      return updated;
    });
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (error) => reject(error);
    });
  };

  // --- AI Logic ---

  const extractContext = async () => {
    if (images.length === 0) return;
    setIsExtracting(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const model = "gemini-3-flash-preview";
      
      const imageParts = images.map(img => ({
        inlineData: {
          mimeType: img.file.type,
          data: img.base64
        }
      }));

      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            parts: [
              ...imageParts,
              { text: "Analyze these reference images. Extract a detailed description of the environment, lighting, atmosphere, and key subject characteristics (clothing, appearance) to maintain consistency in a storyboard. Keep it concise but descriptive. Output in English." }
            ]
          }
        ]
      });

      setContext(response.text || '');
    } catch (error) {
      console.error("Extraction error:", error);
    } finally {
      setIsExtracting(false);
    }
  };

  const generateStoryboard = async () => {
    if (!context) return;
    setIsGenerating(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const model = "gemini-3-flash-preview";

      const prompt = `
        Based on this visual context: "${context}"
        And this storyline/plot: "${storyline}"
        
        Create a detailed 3x3 storyboard prompt for an image generation AI (like Midjourney) AND individual Image-to-Video (I2V) prompts for each of the 9 scenes.
        
        The storyboard must have 9 scenes with these specific shot sizes:
        ${scenes.map(s => `Scene ${s.id}: ${SHOT_SIZES.find(sz => sz.id === s.shotSize)?.label}`).join('\n')}

        The scenes should follow the narrative arc of the provided storyline while maintaining the visual consistency from the context.
        
        For EACH of the 9 scenes, you must also generate a "Video Motion Prompt" (Image-to-Video) that includes:
        1. Camera Movement (e.g., pan, tilt, zoom, dolly, tracking)
        2. Character Action/Movement
        3. Sound/Atmosphere description
        4. Visual Effects/Atmospheric effects
        
        You must provide two versions: English and Chinese.
        
        Output as a JSON object with these keys:
        "en": The full 3x3 grid prompt in English.
        "cn": The full 3x3 grid prompt in Chinese.
        "videoPromptsEn": An array of 9 strings, each being the video motion prompt for that scene in English.
        "videoPromptsCn": An array of 9 strings, each being the video motion prompt for that scene in Chinese.

        The "en" and "cn" grid prompts must follow this structure EXACTLY:
        Based on [Brief Summary of Context & Storyline], create a consistent [3x3] grid image, including [9] different camera angles in the same environment, maintaining absolute consistency in character/object, clothing, and lighting, [8K] resolution, [16:9] aspect ratio.
        Scene 01: [Detailed description]
        ...
        Scene 09: [Detailed description]
      `;

      const response = await ai.models.generateContent({
        model,
        contents: [{ parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
        }
      });

      const result = JSON.parse(response.text || '{}');
      setGeneratedPrompts(result);
    } catch (error) {
      console.error("Generation error:", error);
    } finally {
      setIsGenerating(false);
    }
  };

  const copyToClipboard = (textToCopy?: string) => {
    if (!generatedPrompts) return;
    const text = textToCopy || (language === 'en' ? generatedPrompts.en : generatedPrompts.cn);
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // --- Render Helpers ---

  const applyPreset = (presetSequence: string[]) => {
    setScenes(presetSequence.map((shot, i) => ({ id: i + 1, shotSize: shot, description: '' })));
  };

  const resetAll = () => {
    images.forEach(img => URL.revokeObjectURL(img.preview));
    setImages([]);
    setContext('');
    setStoryline('');
    setGeneratedPrompts(null);
    setScenes(CINEMATIC_PRESETS[0].sequence.map((shot, i) => ({ id: i + 1, shotSize: shot, description: '' })));
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#E0E0E0] font-sans selection:bg-emerald-500/30 pb-20">
      {/* Header */}
      <header className="border-b border-white/5 bg-black/40 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center">
              <LayoutGrid className="w-5 h-5 text-black" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight">Storyboard AI Architect</h1>
          </div>
          <div className="flex items-center gap-4">
            <button 
              onClick={resetAll}
              className="text-[10px] font-bold text-white/40 hover:text-white transition-colors uppercase tracking-widest flex items-center gap-2"
            >
              <RefreshCw className="w-3 h-3" />
              Reset All
            </button>
            <div className="h-4 w-[1px] bg-white/10" />
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-white/40">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              SYSTEM READY
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10">
        
        {/* Left Column: Input & Configuration */}
        <div className="lg:col-span-5 space-y-8">
          
          {/* Image Upload Section */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-widest text-white/60 flex items-center gap-2">
                <ImageIcon className="w-4 h-4" />
                Reference Images
              </h2>
              <span className="text-[10px] font-mono text-white/30">{images.length}/5 IMAGES</span>
            </div>
            
            <div 
              {...getRootProps()} 
              className={cn(
                "border-2 border-dashed rounded-2xl p-8 transition-all duration-300 cursor-pointer group",
                isDragActive ? "border-emerald-500 bg-emerald-500/5" : "border-white/10 hover:border-white/20 hover:bg-white/5"
              )}
            >
              <input {...getInputProps()} />
              <div className="flex flex-col items-center text-center gap-3">
                <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Upload className="w-6 h-6 text-white/40" />
                </div>
                <div>
                  <p className="text-sm font-medium">Drop images here or click to browse</p>
                  <p className="text-xs text-white/30 mt-1">Supports PNG, JPG (Max 5 images)</p>
                </div>
              </div>
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-5 gap-3">
                {images.map((img, idx) => (
                  <div key={idx} className="relative aspect-square rounded-lg overflow-hidden group border border-white/10">
                    <img src={img.preview} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    <button 
                      onClick={() => removeImage(idx)}
                      className="absolute top-1 right-1 p-1 bg-black/60 rounded-md opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={extractContext}
              disabled={images.length === 0 || isExtracting}
              className="w-full py-3 bg-white text-black rounded-xl font-semibold text-sm flex items-center justify-center gap-2 hover:bg-emerald-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isExtracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              Extract Context Prompt
            </button>
          </section>

          {/* Storyline Section */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-widest text-white/60 flex items-center gap-2">
                <LayoutGrid className="w-4 h-4" />
                Storyline / Plot
              </h2>
            </div>
            <textarea
              value={storyline}
              onChange={(e) => setStoryline(e.target.value)}
              placeholder="Enter your storyline or specific plot points here... (e.g., A detective finds a mysterious letter in a dark alley, leading to a high-speed chase.)"
              className="w-full h-32 bg-white/5 border border-white/10 rounded-xl p-4 text-sm text-white/80 placeholder:text-white/20 focus:outline-none focus:border-emerald-500/50 transition-colors resize-none"
            />
          </section>

          {/* Context Display */}
          <AnimatePresence>
            {context && (
              <motion.section 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4"
              >
                <h2 className="text-sm font-semibold uppercase tracking-widest text-white/60 flex items-center gap-2">
                  <ChevronRight className="w-4 h-4" />
                  Extracted Context
                </h2>
                <div className="p-4 bg-white/5 border border-white/10 rounded-xl text-sm leading-relaxed text-white/80 italic">
                  {context}
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* Scene Configuration */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-widest text-white/60 flex items-center gap-2">
                <Camera className="w-4 h-4" />
                Shot Sequence (3x3 Grid)
              </h2>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono text-white/30 uppercase">Presets:</span>
                <div className="flex gap-1">
                  {CINEMATIC_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      onClick={() => applyPreset(preset.sequence)}
                      title={preset.name}
                      className="px-2 py-1 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-[9px] font-bold transition-colors"
                    >
                      {preset.name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {scenes.map((scene, idx) => (
                <div key={scene.id} className="p-3 bg-white/5 border border-white/10 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-white/30">SCENE {scene.id.toString().padStart(2, '0')}</span>
                  </div>
                  <select 
                    value={scene.shotSize}
                    onChange={(e) => {
                      const newScenes = [...scenes];
                      newScenes[idx].shotSize = e.target.value;
                      setScenes(newScenes);
                    }}
                    className="w-full bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
                  >
                    {SHOT_SIZES.map(sz => (
                      <option key={sz.id} value={sz.id} className="bg-[#1A1A1A]">{sz.label}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            
            <button
              onClick={generateStoryboard}
              disabled={!context || isGenerating}
              className="w-full py-4 bg-emerald-500 text-black rounded-xl font-bold text-sm flex items-center justify-center gap-2 hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-50"
            >
              {isGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <LayoutGrid className="w-5 h-5" />}
              Generate Final Storyboard Prompt
            </button>
          </section>
        </div>

        {/* Right Column: Results */}
        <div className="lg:col-span-7">
          <div className="sticky top-24 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-widest text-white/60 flex items-center gap-2">
                <Languages className="w-4 h-4" />
                Generated Output
              </h2>
              {generatedPrompts && (
                <div className="flex items-center gap-3">
                  <div className="flex bg-white/5 rounded-lg p-1 border border-white/10">
                    <button 
                      onClick={() => setOutputMode('grid')}
                      className={cn(
                        "px-3 py-1 rounded-md text-[10px] font-bold transition-all",
                        outputMode === 'grid' ? "bg-emerald-500 text-black" : "text-white/40 hover:text-white"
                      )}
                    >
                      GRID
                    </button>
                    <button 
                      onClick={() => setOutputMode('video')}
                      className={cn(
                        "px-3 py-1 rounded-md text-[10px] font-bold transition-all",
                        outputMode === 'video' ? "bg-emerald-500 text-black" : "text-white/40 hover:text-white"
                      )}
                    >
                      VIDEO
                    </button>
                  </div>
                  <div className="flex bg-white/5 rounded-lg p-1 border border-white/10">
                    <button 
                      onClick={() => setLanguage('en')}
                      className={cn(
                        "px-3 py-1 rounded-md text-[10px] font-bold transition-all",
                        language === 'en' ? "bg-white text-black" : "text-white/40 hover:text-white"
                      )}
                    >
                      EN
                    </button>
                    <button 
                      onClick={() => setLanguage('cn')}
                      className={cn(
                        "px-3 py-1 rounded-md text-[10px] font-bold transition-all",
                        language === 'cn' ? "bg-white text-black" : "text-white/40 hover:text-white"
                      )}
                    >
                      CN
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="min-h-[400px] bg-white/5 border border-white/10 rounded-2xl p-8 relative overflow-hidden group">
              {/* Decorative background element */}
              <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/5 blur-[100px] -mr-32 -mt-32 pointer-events-none" />
              
              {!generatedPrompts && !isGenerating && (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-4 opacity-40">
                  <div className="w-16 h-16 rounded-full border-2 border-dashed border-white/20 flex items-center justify-center">
                    <LayoutGrid className="w-8 h-8" />
                  </div>
                  <p className="text-sm font-medium">Configure your scenes and click generate<br/>to see the final prompt architecture.</p>
                </div>
              )}

              {isGenerating && (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
                  <Loader2 className="w-10 h-10 text-emerald-500 animate-spin" />
                  <p className="text-sm font-mono tracking-tighter text-emerald-500/60 animate-pulse">ARCHITECTING STORYBOARD...</p>
                </div>
              )}

              {generatedPrompts && !isGenerating && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="relative h-full"
                >
                  {outputMode === 'grid' ? (
                    <>
                      <button 
                        onClick={() => copyToClipboard()}
                        className="absolute top-0 right-0 p-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors flex items-center gap-2 text-[10px] font-bold z-10"
                      >
                        {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        {copied ? 'COPIED' : 'COPY GRID PROMPT'}
                      </button>
                      
                      <div className="prose prose-invert max-w-none">
                        <pre className="whitespace-pre-wrap font-mono text-sm leading-relaxed text-white/90 bg-transparent p-0 border-none">
                          {language === 'en' ? generatedPrompts.en : generatedPrompts.cn}
                        </pre>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-6">
                      <div className="flex items-center justify-between sticky top-0 bg-[#0A0A0A]/80 backdrop-blur-sm py-2 z-10 border-b border-white/5 mb-4">
                        <h3 className="text-xs font-bold text-emerald-500 uppercase tracking-widest">Video Motion Prompts</h3>
                        <button 
                          onClick={() => copyToClipboard((language === 'en' ? generatedPrompts.videoPromptsEn : generatedPrompts.videoPromptsCn).join('\n\n'))}
                          className="p-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors flex items-center gap-2 text-[10px] font-bold"
                        >
                          {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                          COPY ALL
                        </button>
                      </div>
                      <div className="space-y-4">
                        {(language === 'en' ? generatedPrompts.videoPromptsEn : generatedPrompts.videoPromptsCn).map((p, i) => (
                          <div key={i} className="p-4 bg-white/5 border border-white/10 rounded-xl space-y-2 group/item">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-mono text-white/30 uppercase">Scene {i + 1}</span>
                              <button 
                                onClick={() => copyToClipboard(p)}
                                className="opacity-0 group-hover/item:opacity-100 transition-opacity p-1 hover:bg-white/10 rounded"
                              >
                                <Copy className="w-3 h-3 text-white/40" />
                              </button>
                            </div>
                            <p className="text-xs font-mono leading-relaxed text-white/80">{p}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </div>

            <div className="p-6 bg-emerald-500/5 border border-emerald-500/10 rounded-2xl space-y-3">
              <h3 className="text-xs font-bold text-emerald-500 uppercase tracking-widest">Usage Tip</h3>
              <p className="text-xs text-white/60 leading-relaxed">
                This prompt is optimized for Midjourney and Stable Diffusion. Use the 3x3 grid format to ensure visual consistency across all panels. The extracted context ensures that your character and environment remain stable throughout the sequence.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/5 py-10 mt-20">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-6">
          <p className="text-xs text-white/20 font-mono">© 2026 STORYBOARD AI ARCHITECT v1.0.4</p>
          <div className="flex items-center gap-8">
            <a href="#" className="text-[10px] font-bold text-white/40 hover:text-white transition-colors uppercase tracking-widest">Documentation</a>
            <a href="#" className="text-[10px] font-bold text-white/40 hover:text-white transition-colors uppercase tracking-widest">API Status</a>
            <a href="#" className="text-[10px] font-bold text-white/40 hover:text-white transition-colors uppercase tracking-widest">Support</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
