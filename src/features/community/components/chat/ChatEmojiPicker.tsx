import React, { useState, useMemo } from 'react';
import { Search, X, Clock, Smile, Hand, Heart, GraduationCap, Sparkles } from 'lucide-react';

const RECENT_EMOJIS_STORAGE_KEY = 'mindflow_chat_recent_emojis_v1';
const MAX_RECENT_EMOJIS = 18;

export interface EmojiEntry {
  emoji: string;
  keywords: string;
}

export type EmojiCategoryId = 'recent' | 'smileys' | 'gestures' | 'hearts' | 'study' | 'symbols';

interface EmojiCategory {
  id: EmojiCategoryId;
  label: string;
  icon: React.ReactNode;
  items: EmojiEntry[];
}

const SMILEYS: EmojiEntry[] = [
  { emoji: '😀', keywords: 'grinning happy smile face' },
  { emoji: '😃', keywords: 'smiley happy big grin' },
  { emoji: '😄', keywords: 'smile laugh happy' },
  { emoji: '😁', keywords: 'beaming grin teeth' },
  { emoji: '😅', keywords: 'sweat smile nervous relief' },
  { emoji: '😂', keywords: 'joy laugh tears funny lol' },
  { emoji: '🤣', keywords: 'rofl laugh rolling floor' },
  { emoji: '😊', keywords: 'blush warm smile' },
  { emoji: '😇', keywords: 'angel halo innocent' },
  { emoji: '🙂', keywords: 'slight smile calm' },
  { emoji: '😉', keywords: 'wink playful' },
  { emoji: '😍', keywords: 'heart eyes love' },
  { emoji: '🥰', keywords: 'love hearts smiling' },
  { emoji: '😘', keywords: 'kiss love' },
  { emoji: '😋', keywords: 'yummy delicious' },
  { emoji: '😜', keywords: 'wink tongue crazy' },
  { emoji: '🤪', keywords: 'zany silly' },
  { emoji: '🤨', keywords: 'eyebrow raised doubt' },
  { emoji: '🧐', keywords: 'monocle inspect study' },
  { emoji: '🤓', keywords: 'nerd glasses geek study' },
  { emoji: '😎', keywords: 'cool sunglasses' },
  { emoji: '🤩', keywords: 'star struck excited' },
  { emoji: '🥳', keywords: 'party celebrate birthday' },
  { emoji: '😏', keywords: 'smirk confident' },
  { emoji: '🤔', keywords: 'thinking hmm ponder' },
  { emoji: '🤗', keywords: 'hug warm friendly' },
  { emoji: '🫡', keywords: 'salute respect yes sir' },
  { emoji: '😐', keywords: 'neutral' },
  { emoji: '🙄', keywords: 'eye roll' },
  { emoji: '😴', keywords: 'sleep tired late night' },
  { emoji: '🤯', keywords: 'mind blown shocked amazed' },
  { emoji: '😮', keywords: 'surprised wow oh' },
  { emoji: '😢', keywords: 'cry sad tear' },
  { emoji: '😭', keywords: 'sob crying sad' },
  { emoji: '😤', keywords: 'determined huff' },
  { emoji: '🥺', keywords: 'pleading puppy eyes' },
];

const GESTURES: EmojiEntry[] = [
  { emoji: '👍', keywords: 'thumbs up yes good ok' },
  { emoji: '👎', keywords: 'thumbs down no' },
  { emoji: '👏', keywords: 'clap applause bravo' },
  { emoji: '🙌', keywords: 'hands raised celebrate' },
  { emoji: '🙏', keywords: 'pray please thank you namaste' },
  { emoji: '🤝', keywords: 'handshake deal agree' },
  { emoji: '💪', keywords: 'muscle strong power study hard' },
  { emoji: '✌️', keywords: 'peace victory two' },
  { emoji: '🤞', keywords: 'crossed fingers luck hope' },
  { emoji: '👌', keywords: 'ok perfect nice' },
  { emoji: '🤙', keywords: 'call me chill' },
  { emoji: '👋', keywords: 'wave hello hi bye' },
  { emoji: '🫶', keywords: 'heart hands love' },
  { emoji: '✍️', keywords: 'writing notes pen' },
  { emoji: '☝️', keywords: 'point up one' },
  { emoji: '👇', keywords: 'point down below' },
  { emoji: '👉', keywords: 'point right' },
  { emoji: '👈', keywords: 'point left' },
];

const HEARTS: EmojiEntry[] = [
  { emoji: '❤️', keywords: 'red heart love' },
  { emoji: '🧡', keywords: 'orange heart' },
  { emoji: '💛', keywords: 'yellow heart' },
  { emoji: '💚', keywords: 'green heart' },
  { emoji: '💙', keywords: 'blue heart' },
  { emoji: '💜', keywords: 'purple heart mindflow' },
  { emoji: '🖤', keywords: 'black heart' },
  { emoji: '🤍', keywords: 'white heart' },
  { emoji: '💖', keywords: 'sparkling heart' },
  { emoji: '💗', keywords: 'growing heart' },
  { emoji: '💓', keywords: 'beating heart' },
  { emoji: '💘', keywords: 'cupid heart' },
  { emoji: '💝', keywords: 'gift heart' },
  { emoji: '❤️‍🔥', keywords: 'heart on fire passion' },
  { emoji: '🫂', keywords: 'hug support' },
];

const STUDY: EmojiEntry[] = [
  { emoji: '📚', keywords: 'books study library reading' },
  { emoji: '📖', keywords: 'open book read chapter' },
  { emoji: '📝', keywords: 'memo notes write exam' },
  { emoji: '✏️', keywords: 'pencil write' },
  { emoji: '🖊️', keywords: 'pen' },
  { emoji: '🧠', keywords: 'brain mindflow think smart' },
  { emoji: '💡', keywords: 'light bulb idea insight' },
  { emoji: '🎯', keywords: 'target goal exam focus' },
  { emoji: '🎓', keywords: 'graduation cap degree exam' },
  { emoji: '📊', keywords: 'chart stats analytics' },
  { emoji: '📈', keywords: 'growth chart rank up' },
  { emoji: '🔬', keywords: 'microscope science' },
  { emoji: '🧪', keywords: 'test tube chemistry' },
  { emoji: '⚖️', keywords: 'justice polity law' },
  { emoji: '🌍', keywords: 'globe geography world' },
  { emoji: '🗺️', keywords: 'map history geography' },
  { emoji: '💻', keywords: 'laptop computer code' },
  { emoji: '⏱️', keywords: 'timer stopwatch mock test' },
];

const SYMBOLS: EmojiEntry[] = [
  { emoji: '🔥', keywords: 'fire lit hot streak' },
  { emoji: '✨', keywords: 'sparkles magic shine' },
  { emoji: '💯', keywords: '100 hundred perfect score' },
  { emoji: '🎉', keywords: 'party popper celebration' },
  { emoji: '🏆', keywords: 'trophy winner rank 1' },
  { emoji: '🥇', keywords: 'gold medal first' },
  { emoji: '⭐', keywords: 'star favorite' },
  { emoji: '🌟', keywords: 'glowing star' },
  { emoji: '⚡', keywords: 'lightning fast zap' },
  { emoji: '✅', keywords: 'check mark done correct' },
  { emoji: '❌', keywords: 'cross wrong incorrect' },
  { emoji: '❓', keywords: 'question doubt' },
  { emoji: '❗', keywords: 'important exclamation' },
  { emoji: '📌', keywords: 'pin save remember' },
  { emoji: '🚀', keywords: 'rocket launch fast' },
  { emoji: '🔔', keywords: 'bell alert' },
];

const DEFAULT_RECENTS = ['👍', '❤️', '😂', '🔥', '🙏', '💯', '🎉', '✨', '📚', '💡', '🤔', '🎯'];

function loadRecentEmojis(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_RECENTS;
  try {
    const raw = window.localStorage.getItem(RECENT_EMOJIS_STORAGE_KEY);
    if (!raw) return DEFAULT_RECENTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter((e): e is string => typeof e === 'string').slice(0, MAX_RECENT_EMOJIS);
    }
  } catch {
    // Ignore storage failures
  }
  return DEFAULT_RECENTS;
}

function saveRecentEmoji(emoji: string): string[] {
  const prev = loadRecentEmojis();
  const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, MAX_RECENT_EMOJIS);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(RECENT_EMOJIS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

interface ChatEmojiPickerProps {
  onSelectEmoji: (emoji: string) => void;
  onClose?: () => void;
}

export const ChatEmojiPicker: React.FC<ChatEmojiPickerProps> = ({
  onSelectEmoji,
  onClose,
}) => {
  const [activeCategory, setActiveCategory] = useState<EmojiCategoryId>('smileys');
  const [searchQuery, setSearchQuery] = useState('');
  const [recents, setRecents] = useState<string[]>(() => loadRecentEmojis());

  const categories: EmojiCategory[] = useMemo(
    () => [
      {
        id: 'recent',
        label: 'Recent',
        icon: <Clock size={16} />,
        items: recents.map((emoji) => ({ emoji, keywords: 'recent' })),
      },
      { id: 'smileys', label: 'Smileys', icon: <Smile size={16} />, items: SMILEYS },
      { id: 'gestures', label: 'Gestures', icon: <Hand size={16} />, items: GESTURES },
      { id: 'hearts', label: 'Hearts', icon: <Heart size={16} />, items: HEARTS },
      { id: 'study', label: 'Study', icon: <GraduationCap size={16} />, items: STUDY },
      { id: 'symbols', label: 'Symbols', icon: <Sparkles size={16} />, items: SYMBOLS },
    ],
    [recents]
  );

  const allEntries = useMemo(
    () => [...SMILEYS, ...GESTURES, ...HEARTS, ...STUDY, ...SYMBOLS],
    []
  );

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return allEntries.filter(
        (item) => item.keywords.includes(q) || item.emoji.includes(q)
      );
    }
    return categories.find((c) => c.id === activeCategory)?.items || SMILEYS;
  }, [searchQuery, activeCategory, categories, allEntries]);

  const handlePick = (emoji: string) => {
    setRecents(saveRecentEmoji(emoji));
    onSelectEmoji(emoji);
  };

  return (
    <div
      data-testid="chat-emoji-picker-drawer"
      className="mb-2 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xl overflow-hidden flex flex-col"
    >
      {/* Category Tabs */}
      <div
        role="tablist"
        aria-label="Emoji categories"
        className="flex items-center justify-between gap-1 px-2 pt-1.5 pb-1 border-b border-slate-100 dark:border-slate-800 overflow-x-auto no-scrollbar"
      >
        {categories.map((cat) => {
          const isSelected = !searchQuery.trim() && activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-label={cat.label}
              data-testid={`emoji-tab-${cat.id}`}
              onClick={() => {
                setSearchQuery('');
                setActiveCategory(cat.id);
              }}
              className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl flex items-center justify-center gap-1 text-xs font-semibold shrink-0 active:scale-95 transition-all cursor-pointer ${
                isSelected
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {cat.icon}
              <span className="hidden sm:inline">{cat.label}</span>
            </button>
          );
        })}

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close emoji picker"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Quick Search */}
      <div className="px-2.5 pt-2 pb-1">
        <div className="flex items-center gap-2 px-2.5 py-0.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
          <Search size={14} className="text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search emoji (e.g. study, fire, heart)..."
            aria-label="Search emojis"
            data-testid="emoji-search-input"
            className="flex-1 bg-transparent border-none text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-0 py-2"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear emoji search"
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer shrink-0"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Emoji Grid */}
      <div className="max-h-48 overflow-y-auto px-2 pb-2 pt-1 grid grid-cols-7 sm:grid-cols-9 gap-0.5 scrollbar-thin">
        {visibleEntries.length === 0 ? (
          <div className="col-span-full py-6 text-center text-xs text-slate-400">
            No matching emojis
          </div>
        ) : (
          visibleEntries.map((item, idx) => (
            <button
              key={`${item.emoji}-${idx}`}
              type="button"
              onClick={() => handlePick(item.emoji)}
              className="min-w-[44px] min-h-[44px] text-xl flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-90 transition-transform cursor-pointer"
              aria-label={`Insert ${item.emoji}`}
            >
              {item.emoji}
            </button>
          ))
        )}
      </div>
    </div>
  );
};
