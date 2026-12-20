import { useState, useEffect, useRef } from "react";
import Cookies from "js-cookie";
import { ImagePlus, Mic, MicOff, X } from "lucide-react";
import { aiService } from "../../../services/user/ai.service";
import { chatConversation } from "../../../services/user/chatConversation.js";
import {
  attachRecommendation,
  cardTracking,
  firstImpression,
  sendRecommendationEvent,
} from "../../../services/user/recommendationExposure.js";

const HISTORY_KEY = "kyro.chat.history.v1";
const LEGACY_HISTORY_COOKIE = "tech_shop_rasa_chat_history";
const WELCOME_MESSAGE = {
  sender: "bot",
  content: "Xin chào! Tôi là trợ lý Kyro Store AI. Tôi có thể giúp gì cho bạn?",
};

const readHistory = () => {
  let savedHistory;
  try {
    savedHistory = sessionStorage.getItem(HISTORY_KEY);
  } catch {
    // The widget also works when the browser blocks storage.
  }

  try {
    const messages = JSON.parse(savedHistory ?? Cookies.get(LEGACY_HISTORY_COOKIE) ?? "[]");
    if (Array.isArray(messages)) {
      const history = messages.filter((message) =>
        ["bot", "user"].includes(message?.sender) && typeof message.content === "string"
      ).map((message) => {
        if (!message.isHTML) return message;
        const template = document.createElement("template");
        template.innerHTML = message.content;
        template.content.querySelectorAll("br").forEach((lineBreak) => lineBreak.replaceWith("\n"));
        return { ...message, content: template.content.textContent, isHTML: false };
      });
      if (history.length) return history;
    }
  } catch {
    // An invalid saved transcript starts with the welcome message.
  }
  return [WELCOME_MESSAGE];
};

const renderReply = (content) => {
  const markup = /\[([^\]\n]+)\]\(([^\s)]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
  const parts = [];
  let offset = 0;
  for (const match of content.matchAll(markup)) {
    const [token, label, url, bold, italic] = match;
    const key = match.index;
    parts.push(content.slice(offset, key));
    if (url && /^(?:https?:\/\/|\/(?![/\\]))/i.test(url)) {
      parts.push(
        <a key={key} href={url} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-600 underline hover:text-blue-800">
          {label} 🔗
        </a>
      );
    } else if (bold) {
      parts.push(<strong key={key}>{bold}</strong>);
    } else if (italic) {
      parts.push(<em key={key}>{italic}</em>);
    } else {
      parts.push(token);
    }
    offset = key + token.length;
  }
  parts.push(content.slice(offset));
  return parts;
};

// Chat cards render as soon as the reply arrives inside the open widget, so they
// count as shown then; each (reply, product) pair is reported once.
const trackChatCards = (products, response) => {
  const tagged = attachRecommendation(products, response, "chat");
  tagged.forEach((prod, index) => {
    const tracking = cardTracking(prod, index);
    const pid = prod?.product_id || prod?.id;
    if (tracking && pid && firstImpression(tracking.recommendationId, pid)) {
      sendRecommendationEvent("IMPRESSION", pid, tracking);
    }
  });
  return tagged;
};

const reportChatClick = (prod, index) => {
  const tracking = cardTracking(prod, index);
  const pid = prod?.product_id || prod?.id;
  sendRecommendationEvent("CLICK", pid, tracking);
};

async function prepareImage(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error("Chọn ảnh JPG, PNG hoặc WebP tối đa 10 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    // Let the AI service normalize the original pixels, just like a direct API upload.
    // Only resize/re-encode files outside its upload limits.
    if (file.size <= 2 * 1024 * 1024 && Math.max(bitmap.width, bitmap.height) <= 2048) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
    }
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    bitmap.close();
  }
}

const ChatBot = () => {
  const [messages, setMessages] = useState(readHistory);
  const [inputValue, setInputValue] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);
  const pendingReply = useRef(null);
  const imageInput = useRef(null);
  const [attachment, setAttachment] = useState(null);
  const [imageError, setImageError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const imageRequest = useRef(0);
  const recognitionRef = useRef(null);
  const voiceBaseRef = useRef("");
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors when recognition has already ended.
      }
    }
  };

  useEffect(() => () => stopListening(), []);

  const toggleVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError("Trình duyệt chưa hỗ trợ nhập giọng nói. Hãy dùng Chrome hoặc Edge.");
      return;
    }
    if (isListening) {
      stopListening();
      return;
    }
    setVoiceError("");
    voiceBaseRef.current = inputValue.trim();
    const recognition = new SpeechRecognition();
    recognition.lang = "vi-VN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
    };
    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i][0].transcript;
      }
      const clean = transcript.trim();
      setInputValue(voiceBaseRef.current ? `${voiceBaseRef.current} ${clean}` : clean);
    };
    recognition.onerror = (event) => {
      console.warn("SpeechRecognition error:", event.error, event.message || "");
      if (event.error === "not-allowed") {
        setVoiceError("Bạn chưa cấp quyền micro cho trình duyệt.");
      } else if (event.error === "service-not-allowed") {
        setVoiceError("Trình duyệt đang chặn dịch vụ giọng nói (thử mở bằng Google Chrome).");
      } else if (event.error === "audio-capture") {
        setVoiceError("Không tìm thấy micro đang hoạt động. Kiểm tra cài đặt Sound trong Windows.");
      } else if (event.error === "network") {
        setVoiceError("Lỗi kết nối dịch vụ nhận diện giọng nói (Edge/Brave hay bị chặn, thử Google Chrome).");
      } else if (event.error === "language-not-supported") {
        setVoiceError("Trình duyệt chưa hỗ trợ nhận diện tiếng Việt (vi-VN).");
      } else if (event.error === "no-speech") {
        setVoiceError("Chưa nghe thấy giọng nói. Bạn thử nói gần micro hơn nhé.");
      } else if (event.error !== "aborted") {
        setVoiceError(`Không nhận diện được giọng nói (${event.error}). Bạn thử lại nhé.`);
      }
    };
    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceError("Không thể khởi động micro. Bạn thử lại nhé.");
    }
  };

  const selectImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const request = ++imageRequest.current;
    setAttachment(null);
    setImageError("");
    setPreparing(true);
    try {
      const preview = await prepareImage(file);
      if (imageRequest.current === request) setAttachment(preview);
    } catch (error) {
      if (imageRequest.current === request) {
        setImageError(error.name === "Error" ? error.message : "Không đọc được ảnh. Bạn chọn ảnh khác nhé.");
      }
    } finally {
      if (imageRequest.current === request) setPreparing(false);
    }
  };

  useEffect(() => {
    if (messages.length === 1 && messages[0] === WELCOME_MESSAGE) return;
    try {
      const history = messages.map((message) => message.attachment
        ? { sender: message.sender, content: "[Ảnh] " + message.content }
        : message);
      sessionStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      if (Cookies.get(LEGACY_HISTORY_COOKIE)) Cookies.remove(LEGACY_HISTORY_COOKIE);
    } catch {
      // Keep the current chat usable when storage is unavailable.
    }
  }, [messages]);

  useEffect(() => {
    if (isOpen && messagesEndRef.current) {
        messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);


  const sendMessage = async () => {
    stopListening();
    if (preparing || pendingReply.current || (!inputValue.trim() && !attachment)) return;
    const messageToSend = inputValue.trim() || "Đây là sản phẩm nào?";

    const request = {};
    pendingReply.current = request;
    setMessages((prev) => [...prev, { sender: "user", content: messageToSend, attachment }]);
    setAttachment(null);
    setImageError("");
    setVoiceError("");
    setInputValue("");
    setIsTyping(true);

    try {
      const data = await aiService.chat(messageToSend, {
        conversationId: chatConversation.get(),
        imageBase64: attachment?.split(",")[1],
      });
      if (pendingReply.current !== request) return;

      chatConversation.set(data?.conversation_id);
      const recommendedProducts = trackChatCards(data?.recommended_products || [], data);
      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          content: data?.reply || "Xin lỗi, hiện tại tôi chưa tìm thấy phản hồi phù hợp.",
          recommendedProducts,
        },
      ]);
    } catch (error) {
      if (pendingReply.current !== request) return;
      if (attachment) {
        setAttachment(attachment);
        setInputValue(inputValue);
      }
      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          content: attachment && [413, 422].includes(error.status)
            ? "Ảnh không hợp lệ hoặc quá lớn. Bạn chọn ảnh khác nhé."
            : "Xin lỗi, hệ thống AI đang bận. Vui lòng thử lại sau.",
        },
      ]);
    } finally {
      if (pendingReply.current === request) {
        pendingReply.current = null;
        setIsTyping(false);
      }
    }
  };

  const handleFeedback = (msgIndex, type, text) => {
    setMessages((prev) =>
      prev.map((msg, idx) => (idx === msgIndex ? { ...msg, feedback: type } : msg))
    );
    aiService.sendFeedback(type, text);
  };

  const handleKeyPress = (e) => {
    if (e.key === "Enter" && !isTyping) { 
      e.preventDefault();
      sendMessage();
    }
  };

  const clearChatHistory = () => {
    stopListening();
    pendingReply.current = null;
    imageRequest.current += 1;
    setPreparing(false);
    setAttachment(null);
    setImageError("");
    setVoiceError("");
    chatConversation.clear();
    try {
      sessionStorage.removeItem(HISTORY_KEY);
    } catch {
      // The in-memory chat is still cleared below.
    }
    Cookies.remove(LEGACY_HISTORY_COOKIE);
    setIsTyping(false);
    setMessages([WELCOME_MESSAGE]);
  };
  
  return (
    <div className="fixed bottom-4 right-4 z-[110] font-sans">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="w-14 h-14 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-50 transition-colors duration-300"
        aria-label={isOpen ? "Đóng chat" : "Mở chat"}
      >
        {isOpen ? (
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
        ) : (
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
        )}
      </button>

      {isOpen && (
        <div 
            className="absolute bottom-18 right-0 h-125 max-h-[calc(100dvh-6rem)] w-[calc(100vw-2rem)] max-w-sm bg-white rounded-lg shadow-xl flex flex-col border border-gray-300 overflow-hidden"
            role="dialog" aria-modal="true" aria-labelledby="chatbox-header"
        >
          <div id="chatbox-header" className="bg-blue-600 text-white p-3 sm:p-4 rounded-t-lg flex justify-between items-center shrink-0">
            <div>
              <h3 className="font-medium text-sm sm:text-base">Kyro Store Trợ Lý AI</h3>
              <p className="text-xs opacity-80">Tư vấn mua sắm thông minh</p>
            </div>
            <button 
              onClick={clearChatHistory}
              className="bg-blue-700 hover:bg-blue-800 text-white text-xs px-2 py-1 rounded focus:outline-none focus:ring-2 focus:ring-white"
              title="Xóa lịch sử trò chuyện"
            >
              Xóa lịch sử
            </button>
          </div>

          <div className="flex-1 p-3 sm:p-4 overflow-y-auto">
            {messages.map((message, index) => (
              <div key={index} className={`mb-3 sm:mb-4 flex flex-col ${message.sender === "user" ? "items-end" : "items-start"}`}>
                <div className={`flex ${message.sender === "user" ? "justify-end" : "justify-start"} w-full`}>
                  {message.sender === "bot" && (
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-blue-100 flex items-center justify-center mr-2 shrink-0">
                       <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600" viewBox="0 0 20 20" fill="currentColor"><path d="M10 9a3 3 0 100-6 3 3 0 000 6zM6 8a2 2 0 11-4 0 2 2 0 014 0zM1.49 15.326C1.49 13.845 2.73 13 4.21 13h11.58c1.48 0 2.72 1.157 2.72 2.636 0 1.176-.755 2.158-1.788 2.522-.346.124-.698.182-1.048.182H4.21c-1.48 0-2.72-1.157-2.72-2.636z" /></svg>
                    </div>
                  )}
                  <div className={`p-2.5 sm:p-3 rounded-xl max-w-[85%] wrap-break-word text-sm ${ message.sender === "user" ? "bg-blue-600 text-white rounded-br-none" : "bg-gray-100 text-gray-800 rounded-bl-none shadow-xs"}`}>
                    {message.attachment && (
                      <img src={message.attachment} alt="Ảnh bạn đã gửi" className="mb-2 max-h-36 rounded-md object-contain" />
                    )}
                    {message.content && (
                      <p className="whitespace-pre-wrap">
                        {message.sender === "bot" ? renderReply(message.content) : message.content}
                      </p>
                    )}
                    {message.image && <img src={message.image} alt="Hình ảnh từ bot" className="mt-2 rounded-md max-w-full h-auto" />}
                  </div>
                  {message.sender === "user" && (
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-blue-500 flex items-center justify-center ml-2 shrink-0 text-white">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 sm:h-5 sm:w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd" /></svg>
                    </div>
                  )}
                </div>

                {/* Feedback Buttons (Thumbs Up / Thumbs Down) for Bot Messages */}
                {message.sender === "bot" && message.content && (
                  <div className="mt-1.5 pl-9 flex items-center gap-2">
                    <span className="text-[11px] text-gray-400 font-medium">Đánh giá:</span>
                    <button
                      onClick={() => handleFeedback(index, "thumbs_up", message.content)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-all flex items-center gap-1 ${
                        message.feedback === "thumbs_up"
                          ? "bg-green-100 border-green-300 text-green-700"
                          : "bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100"
                      }`}
                      title="Câu trả lời hữu ích"
                    >
                      👍 {message.feedback === "thumbs_up" ? "Đã thích" : "Thích"}
                    </button>
                    <button
                      onClick={() => handleFeedback(index, "thumbs_down", message.content)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-all flex items-center gap-1 ${
                        message.feedback === "thumbs_down"
                          ? "bg-red-100 border-red-300 text-red-700"
                          : "bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100"
                      }`}
                      title="Câu trả lời chưa phù hợp"
                    >
                      👎 {message.feedback === "thumbs_down" ? "Đã bỏ qua" : "Chưa tốt"}
                    </button>
                  </div>
                )}

                {/* Render Product Cards for Bot Messages */}
                {message.sender === "bot" && message.recommendedProducts && message.recommendedProducts.length > 0 && (
                  <div className="mt-2.5 pl-9 space-y-2 w-full max-w-[92%]">
                    <span className="text-[11px] font-bold text-gray-600 flex items-center gap-1">
                      ✨ Thẻ sản phẩm gợi ý:
                    </span>
                    {message.recommendedProducts.map((prod, index) => {
                      const pid = prod.product_id || prod.id;
                      const price = prod.minSalePrice;
                      const priceStr = typeof price === 'number' ? price.toLocaleString('vi-VN') + ' đ' : price;

                      return (
                        <a
                          key={pid}
                          href={`/products/${pid}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => reportChatClick(prod, index)}
                          className="flex items-center gap-3 p-2.5 bg-white border border-gray-200 rounded-xl hover:border-blue-500 hover:shadow-md transition-all text-decoration-none group"
                        >
                          <img
                            src={prod.image_url || "/Placeholder2.png"}
                            alt={prod.title}
                            onError={(e) => { e.target.onerror = null; e.target.src = "/Placeholder2.png"; }}
                            className="w-11 h-11 object-contain rounded-lg bg-gray-50 p-1 shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <h4 className="text-xs font-bold text-gray-900 group-hover:text-blue-600 truncate">
                              {prod.title}
                            </h4>
                            {prod.reason && (
                              <p className="text-[10px] text-purple-600 font-semibold truncate">
                                ✨ {prod.reason}
                              </p>
                            )}
                            <p className="text-xs font-extrabold text-orange-600 mt-0.5">
                              {priceStr || "Xem chi tiết"}
                            </p>
                          </div>
                          <span className="text-blue-600 font-bold text-sm group-hover:translate-x-0.5 transition-transform">
                            ➔
                          </span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
            {isTyping && (
              <div className="flex justify-start mb-3 sm:mb-4">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-blue-100 flex items-center justify-center mr-2 shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600" viewBox="0 0 20 20" fill="currentColor"><path d="M10 9a3 3 0 100-6 3 3 0 000 6zM6 8a2 2 0 11-4 0 2 2 0 014 0zM1.49 15.326C1.49 13.845 2.73 13 4.21 13h11.58c1.48 0 2.72 1.157 2.72 2.636 0 1.176-.755 2.158-1.788 2.522-.346.124-.698.182-1.048.182H4.21c-1.48 0-2.72-1.157-2.72-2.636z" /></svg>
                </div>
                <div className="p-2 sm:p-3 rounded-lg bg-gray-100 text-gray-800 rounded-bl-none">
                  <div className="flex space-x-1">
                    <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-gray-500 animate-bounce" style={{ animationDelay: "0ms" }}></div>
                    <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-gray-500 animate-bounce" style={{ animationDelay: "100ms" }}></div>
                    <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-gray-500 animate-bounce" style={{ animationDelay: "200ms" }}></div>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-gray-200 p-3 sm:p-4 shrink-0">
            {preparing && <p role="status" className="mb-2 text-sm text-gray-600">Đang xử lý ảnh…</p>}
            {isListening && <p role="status" className="mb-2 text-sm text-red-600 font-medium">Đang nghe giọng nói (tiếng Việt)…</p>}
            {imageError && <p role="alert" className="mb-2 text-sm text-red-700">{imageError}</p>}
            {voiceError && <p role="alert" className="mb-2 text-sm text-red-700">{voiceError}</p>}
            {attachment && (
              <div className="relative mb-2 w-fit">
                <img src={attachment} alt="Ảnh đính kèm" className="h-16 max-w-40 rounded-lg border border-gray-200 object-contain" />
                <button type="button" aria-label="Xóa ảnh" onClick={() => setAttachment(null)}
                  className="absolute -top-1 -right-2 rounded-full bg-gray-800 p-1 text-white hover:bg-gray-600">
                  <X size={14} />
                </button>
              </div>
            )}
            <div className="flex">
              <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={selectImage} />
              <button type="button" onClick={() => imageInput.current?.click()} disabled={isTyping || preparing}
                aria-label="Đính kèm ảnh" title="Đính kèm ảnh sản phẩm"
                className="mr-1 rounded-md px-2 text-blue-600 hover:bg-blue-50 disabled:opacity-50">
                <ImagePlus size={22} />
              </button>
              <button type="button" onClick={toggleVoice} disabled={isTyping || preparing}
                aria-label={isListening ? "Dừng ghi âm" : "Nhập bằng giọng nói"}
                title={isListening ? "Dừng ghi âm" : "Nhập bằng giọng nói (tiếng Việt)"}
                className={`mr-2 rounded-md px-2 transition-colors disabled:opacity-50 ${
                  isListening ? "bg-red-50 text-red-600 animate-pulse" : "text-blue-600 hover:bg-blue-50"
                }`}>
                {isListening ? <MicOff size={20} /> : <Mic size={20} />}
              </button>
              <input
                type="text"
                name="chat-input"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={attachment ? "Hỏi về ảnh này..." : "Nhập tin nhắn..."}
                className="min-w-0 flex-1 border border-gray-300 rounded-l-md p-2 text-sm sm:text-base outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                disabled={isTyping}
                aria-label="Chat input"
              />
              <button
                onClick={sendMessage}
                className="bg-blue-600 text-white px-3 sm:px-4 rounded-r-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isTyping || preparing || (!inputValue.trim() && !attachment)} aria-label="Gửi tin nhắn"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatBot;
