"use client"

import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { Send, Bot, ScrollText, Loader2, RotateCcw } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUser } from '@clerk/nextjs';
import { supabase } from '@/lib/supabase';

interface Source {
  source: string;
  page: number;
  content_preview: string;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
  sources?: Source[];
  generating?: boolean;
}

export default function Chat() {
  const { user } = useUser();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const getGreeting = React.useCallback(() => {
    const hour = new Date().getHours();
    const name = user?.firstName || 'User';
    
    if (hour >= 5 && hour < 12) return `Good morning, ${name}. How can Aumlex assist your legal research today?`;
    if (hour >= 12 && hour < 17) return `Good afternoon, ${name}. Shall we review your current case strategy?`;
    if (hour >= 17 && hour < 22) return `Good evening, ${name}. Wrapping up your compliance work for today?`;
    return `It is late, ${name}. Aumlex suggests getting some sleep for a sharp mind tomorrow! But I am here if you need an urgent review.`;
  }, [user]);

  const loadHistory = React.useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('chat_history')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });

    if (error) {
        console.error("Error loading chat:", error);
        setMessages([{ role: 'assistant', content: getGreeting() }]);
    } else if (data && data.length > 0) {
        setMessages(data.map(m => ({ role: m.role, content: m.content })));
    } else {
        setMessages([{ role: 'assistant', content: getGreeting() }]);
    }
  }, [user, getGreeting]);

  useEffect(() => {
    if (user) {
        loadHistory();
    }
  }, [user, loadHistory]);

  const saveMessage = async (role: 'user' | 'assistant', content: string) => {
    if (!user || !content) return;
    await supabase.from('chat_history').insert([
      { user_id: user.id, role, content }
    ]);
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userQuery = input.trim();
    setInput('');
    
    // Add user message to UI and DB
    setMessages((prev) => [...prev, { role: 'user', content: userQuery }]);
    saveMessage('user', userQuery);
    
    // Add empty assistant message placeholder
    const assistantMessageIndex = messages.length + 1;
    setMessages((prev) => [...prev, { role: 'assistant', content: '', generating: true }]);
    
    setLoading(true);

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
      const response = await fetch(`${apiUrl}/chat/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: userQuery }),
      });

      if (!response.ok) throw new Error('Failed to connect to backend.');

      const reader = response.body?.getReader();
      const decoder = new TextDecoder('utf-8');
      
      if (reader) {
        let buffer = '';
        let fullResponse = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            saveMessage('assistant', fullResponse); // Save once done streaming
            break;
          }
          
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          
          for (const part of parts) {
            if (part.startsWith('data: ')) {
              const dataStr = part.replace('data: ', '');
              try {
                const data = JSON.parse(dataStr);
                
                if (data.type === 'sources') {
                  setMessages((prev) => {
                    const newMessages = [...prev];
                    newMessages[assistantMessageIndex] = { ...newMessages[assistantMessageIndex], sources: data.sources };
                    return newMessages;
                  });
                } else if (data.type === 'content') {
                  fullResponse += data.content;
                  setMessages((prev) => {
                    const newMessages = [...prev];
                    newMessages[assistantMessageIndex] = { ...newMessages[assistantMessageIndex], content: fullResponse };
                    return newMessages;
                  });
                } else if (data.type === 'done') {
                    setMessages((prev) => {
                        const newMessages = [...prev];
                        newMessages[assistantMessageIndex] = { ...newMessages[assistantMessageIndex], generating: false };
                        return newMessages;
                    });
                }
              } catch (e) {
                console.error('JSON parsing error:', e, dataStr);
              }
            }
          }
        }
      }
    } catch (error) {
      console.error(error);
      const errorMsg = 'Sorry, I encountered an error while processing your request.';
      setMessages((prev) => {
        const newMessages = [...prev];
        newMessages[assistantMessageIndex] = { role: 'assistant', content: errorMsg, generating: false };
        return newMessages;
      });
      saveMessage('assistant', errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    if (user) {
        await supabase.from('chat_history').delete().eq('user_id', user.id);
    }
    setMessages([{ role: 'assistant', content: getGreeting() }]);
  };

  return (
    <div className="flex flex-col h-full right-0 left-0 bottom-0 top-0 absolute pt-16 md:pt-0">
      <div className="flex justify-end pt-4 px-8 z-20">
        <button 
          onClick={handleReset}
          className="flex items-center gap-2 px-4 py-2 bg-white/50 backdrop-blur-md rounded-xl text-xs font-bold text-gray-400 hover:text-rose-500 hover:bg-rose-50 transition-all border border-transparent hover:border-rose-100"
        >
          <RotateCcw className="w-3 h-3" /> Reset Chat
        </button>
      </div>
      <div className="flex-1 overflow-y-auto w-full max-w-4xl mx-auto px-4 sm:px-8 py-10 space-y-8 scrollbar-hide">
        <AnimatePresence initial={false}>
          {messages.map((msg, index) => (
            <motion.div 
              key={index} 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className={`flex gap-5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="w-10 h-10 rounded-2xl bg-white border border-gray-100 flex items-center justify-center shrink-0 shadow-[0_4px_20px_rgb(0,0,0,0.03)] hidden sm:flex">
                  <Bot className="w-5 h-5 text-blue-600" strokeWidth={1.5} />
                </div>
              )}
              
              <div className={`max-w-[100%] sm:max-w-[85%] rounded-[2rem] p-6 shadow-sm ${
                msg.role === 'user' 
                  ? 'bg-gray-900 text-white rounded-tr-none shadow-xl shadow-gray-200/50' 
                  : 'bg-white border border-gray-100 rounded-tl-none shadow-[0_8px_30px_rgb(0,0,0,0.04)] text-gray-800'
              }`}>
                <div className={`mb-3 flex items-center gap-2 text-[10px] font-sans font-bold uppercase tracking-[0.2em] ${msg.role === 'user' ? 'text-gray-400 opacity-80' : 'text-blue-600'}`}>
                  {msg.role === 'user' ? 'YOU' : 'AUMLEX'}
                  {msg.generating && <Loader2 className="w-3 h-3 animate-spin" />}
                </div>
                <div className={`prose prose-sm md:prose-base max-w-none ${msg.role === 'user' ? 'prose-invert text-white' : 'text-gray-800'}`}>
                  {msg.role === 'assistant' ? (
                    <ReactMarkdown>{msg.content || (msg.generating ? 'Analyzing context...' : '')}</ReactMarkdown>
                  ) : (
                    <p className="font-mormal leading-relaxed my-0">{msg.content}</p>
                  )}
                </div>

                {/* Source Cards block */}
                {msg.sources && msg.sources.length > 0 && (
                  <motion.div 
                    initial={{ opacity: 0, marginTop: 0, height: 0 }}
                    animate={{ opacity: 1, marginTop: 24, height: 'auto' }}
                    className="border-t border-gray-100 pt-5 mt-6"
                  >
                    <h4 className="flex items-center gap-2 text-xs font-semibold text-gray-400 uppercase tracking-widest mb-4 font-sans">
                      <ScrollText className="w-4 h-4 text-blue-500" /> 
                      Reference Sources
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {msg.sources.map((src, idx) => (
                        <div key={idx} className="bg-gray-50/50 rounded-2xl p-4 border border-gray-100/80 hover:border-blue-200 hover:bg-white transition-all duration-300">
                          <div className="text-sm font-semibold text-gray-800 truncate" title={src.source}>
                            {src.source}
                          </div>
                          <div className="text-[11px] font-medium text-blue-500 uppercase tracking-wider mt-1 mb-2">Page {src.page}</div>
                          <div className="text-xs text-gray-500 line-clamp-3 leading-relaxed">
                            &quot;{src.content_preview}&quot;
                          </div>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </div>
            </motion.div>
          ))}
          
          {loading && !messages.find(m => m.generating)?.sources && (
             <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex justify-start gap-4"
              >
                  <div className="w-10 h-10 rounded-2xl bg-white border border-gray-100 flex items-center justify-center shrink-0 shadow-sm hidden sm:flex">
                    <Bot className="w-5 h-5 text-blue-600 animate-pulse" />
                  </div>
                 <div className="bg-white rounded-2xl p-5 border border-gray-100 flex items-center gap-3 shadow-sm rounded-tl-none">
                    <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
                    <span className="text-sm text-gray-500 font-medium tracking-wide">Retrieving intelligence...</span>
                 </div>
             </motion.div>
          )}
        </ AnimatePresence>
        <div ref={messagesEndRef} />
      </div>

      <div className="w-full max-w-4xl mx-auto px-4 sm:px-8 pb-8 mt-auto z-20">
        <form onSubmit={handleSubmit} className="relative flex items-center group">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
            placeholder="Ask Aumlex a legal question..."
            className="w-full py-5 pl-8 pr-16 bg-white/90 backdrop-blur-xl rounded-[2rem] border border-gray-200 text-gray-900 placeholder-gray-400 shadow-[0_8px_30px_rgb(0,0,0,0.06)] focus:outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10 transition-all duration-300 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="absolute right-3 p-3.5 rounded-full bg-gray-900 text-white hover:bg-black hover:scale-105 disabled:bg-gray-100 disabled:text-gray-400 disabled:hover:scale-100 transition-all duration-300 shadow-md"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
        <div className="text-center mt-4 text-[11px] font-medium text-gray-400 uppercase tracking-widest">
          Make sure your documents are indexed to receive contextual answers. 
        </div>
      </div>
    </div>
  );
}
