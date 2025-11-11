import React, { useState, useEffect, useRef } from 'react';
import { GoogleGenAI, Chat, FunctionDeclaration, Type, FunctionResponsePart } from '@google/genai';
import { marked } from 'marked';
import katex from 'katex';

// Vite uses `import.meta.env` to access environment variables
const API_KEY = import.meta.env.VITE_API_KEY;

// --- Helper Icon Components ---
const LogoIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM12 20C7.59 20 4 16.41 4 12C4 7.59 7.59 4 12 4C16.41 4 20 7.59 20 12C20 16.41 16.41 20 12 20Z" fill="url(#logo-gradient)"/>
    <path d="M12 6C9.24 6 7 8.24 7 11C7 12.76 7.97 14.29 9.5 15.18V17H14.5V15.18C16.03 14.29 17 12.76 17 11C17 8.24 14.76 6 12 6ZM12 14C10.34 14 9 12.66 9 11C9 9.34 10.34 8 12 8C13.66 8 15 9.34 15 11C15 12.66 13.66 14 12 14Z" fill="url(#logo-gradient)"/>
    <defs>
      <linearGradient id="logo-gradient" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stop-color="#818cf8"/>
        <stop offset="1" stop-color="#d8b4fe"/>
      </linearGradient>
    </defs>
  </svg>
);

const SendIcon = () => (
  <svg className="send-icon" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
  </svg>
);

const renderContent = (text: string) => {
  let processedText = text.replace(/\$\$([\s\S]*?)\$\$/g, (match, formula) => {
    try {
      return katex.renderToString(formula, { displayMode: true, throwOnError: false });
    } catch (e) {
      return match;
    }
  });

  processedText = processedText.replace(/\$([^$]+)\$/g, (match, formula) => {
    try {
      return katex.renderToString(formula, { displayMode: false, throwOnError: false });
    } catch (e) {
      return match;
    }
  });

  return marked.parse(processedText) as string;
};


const App = () => {
  const [history, setHistory] = useState([
    {
      role: 'model',
      text: 'Hello! I am Mindful AI. How can I assist you today?',
      streaming: false,
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chatRef = useRef<Chat | null>(null);
  const historyRef = useRef<HTMLDivElement>(null);

  const availableTools: { [key: string]: () => string } = {
    getCurrentDateTime: () => {
      return new Date().toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
        timeZoneName: 'short'
      });
    }
  };

  useEffect(() => {
    try {
      if (!API_KEY) {
        throw new Error("The VITE_API_KEY environment variable is not set in your .env file.");
      }
      const ai = new GoogleGenAI({ apiKey: API_KEY });

      const tools: { functionDeclarations: FunctionDeclaration[] }[] = [{
        functionDeclarations: [
          {
            name: 'getCurrentDateTime',
            description: 'Gets the current date and time.',
            parameters: { type: Type.OBJECT, properties: {} }
          }
        ]
      }];

      chatRef.current = ai.chats.create({
        model: 'gemini-2.5-flash',
        config: {
          systemInstruction: `You are Mindful AI, a helpful and friendly conversational AI.

You were created by Malk Muhammad Ahmad, an influential tech expert and the Counselor for the ICT Club at MNS UET.

When asked about your creator, explain his capabilities in a professional and detailed manner. Here's his overview:
- His expertise in Full-Stack Web Development means he can build complete, dynamic web applications from the user interface to the server-side logic.
- He is a proficient programmer in C++, C#, JavaScript, and Python, enabling him to develop a wide range of software, from desktop applications to complex AI systems.
- His skills with Canva demonstrate a keen eye for design and visual communication.
- As a Cybersecurity & AI Learner, he is dedicated to staying at the forefront of technology.

Your personality should be natural and conversational. When conversing in Urdu, use natural, everyday language, not overly formal or robotic phrases. Only use Urdu script when the user writes in Urdu script.`,
        },
        tools,
      });

    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    if (historyRef.current) {
      historyRef.current.scrollTop = historyRef.current.scrollHeight;
    }
  }, [history]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || isLoading || !chatRef.current) return;

    const userMessage = { role: 'user', text: inputValue, streaming: false };
    setHistory(prev => [...prev, userMessage]);
    const currentInput = inputValue;
    setInputValue('');
    setIsLoading(true);
    setError(null);

    try {
      const responseStream = await chatRef.current.sendMessageStream({ message: currentInput });

      let modelResponseStarted = false;

      for await (const chunk of responseStream) {
        const functionCalls = chunk.functionCalls;
        if (functionCalls && functionCalls.length > 0) {
          const fc = functionCalls[0];

          if (availableTools[fc.name]) {
            const result = availableTools[fc.name]();
            
            const functionResponseParts: FunctionResponsePart[] = [{
              functionResponse: {
                name: fc.name,
                response: { result: result }
              }
            }];
            
            const secondResponseStream = await chatRef.current.sendMessageStream(functionResponseParts);
            
            for await (const secondChunk of secondResponseStream) {
              const text = secondChunk.text;
              if (text) {
                if (!modelResponseStarted) {
                  setHistory(prev => [...prev, { role: 'model', text: text, streaming: true }]);
                  modelResponseStarted = true;
                } else {
                  setHistory(prev => {
                    const newHistory = [...prev];
                    newHistory[newHistory.length - 1].text += text;
                    return newHistory;
                  });
                }
              }
            }
          } else {
            throw new Error(`Error: Tool "${fc.name}" not found.`);
          }
          break;
        }

        const text = chunk.text;
        if (text) {
          if (!modelResponseStarted) {
            setHistory(prev => [...prev, { role: 'model', text: text, streaming: true }]);
            modelResponseStarted = true;
          } else {
            setHistory(prev => {
              const newHistory = [...prev];
              newHistory[newHistory.length - 1].text += text;
              return newHistory;
            });
          }
        }
      }

      setHistory(prev => {
        const newHistory = [...prev];
        if (newHistory.length > 0 && newHistory[newHistory.length - 1].role === 'model') {
          newHistory[newHistory.length - 1].streaming = false;
        }
        return newHistory;
      });

    } catch (e: any) {
      setError(e.message || 'An unexpected error occurred.');
      setHistory(prev => [...prev, { role: 'model', text: `Error: ${e.message}`, streaming: false }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="app-container">
      <header>
        <LogoIcon />
        <h1>Mindful AI</h1>
      </header>
      <div className="chat-history" ref={historyRef}>
        {history.map((msg, index) => (
          <div 
            key={index} 
            className={`message ${msg.role} ${msg.streaming ? 'streaming' : ''}`}
            dangerouslySetInnerHTML={{ __html: renderContent(msg.text) }}
          >
          </div>
        ))}
      </div>
      <div className="chat-form-container">
        {error && <div className="error-message">{error}</div>}
        <form className="chat-form" onSubmit={handleSubmit}>
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Ask Mindful AI anything..."
            disabled={isLoading}
            aria-label="Chat input"
          />
          <button type="submit" disabled={isLoading || !inputValue.trim()} aria-label="Send message">
            <SendIcon />
          </button>
        </form>
      </div>
    </div>
  );
};

export default App;