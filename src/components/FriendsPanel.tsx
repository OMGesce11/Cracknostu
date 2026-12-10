import { FolderUp, Mic, Monitor, Trash2, UserPlus, Users } from "lucide-react";
import { useRef, useState } from "react";
import {
  addFriend,
  loadFriends,
  removeFriend,
  type Friend,
} from "../lib/friends";

type FriendsPanelProps = {
  onVoiceCall: (friend: Friend) => void;
  onCoBrowseInvite: (friend: Friend) => void;
  onSendFile: (friend: Friend, file: File) => void;
};

/**
 * Kalıcı Arkadaş Listesi + Tek Tıkla Sesli Arama / Ortak Tarayıcı Daveti / P2P Dosya Gönderimi.
 */
export function FriendsPanel({
  onVoiceCall,
  onCoBrowseInvite,
  onSendFile,
}: FriendsPanelProps) {
  const [friends, setFriends] = useState<Friend[]>(() => loadFriends());
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeFriendRef = useRef<Friend | null>(null);

  const handleAdd = (event: React.FormEvent) => {
    event.preventDefault();
    const result = addFriend(friends, code, name);
    if (!result.ok) {
      setError(result.error ?? "Eklenemedi");
      return;
    }
    setFriends(result.list);
    setCode("");
    setName("");
    setError(null);
  };

  const targetFriend =
    friends.find((f) => f.id === selectedFriendId) ?? null;

  return (
    <div
      data-friends-panel
      tabIndex={0}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files?.[0];
        if (file && targetFriend) onSendFile(targetFriend, file);
        else if (file) setError("Önce bir arkadaş seçin veya dosyayı arkadaşın kartına bırakın");
      }}
      onPaste={(event) => {
        const file = event.clipboardData.files?.[0];
        if (file && targetFriend) {
          event.preventDefault();
          event.stopPropagation();
          onSendFile(targetFriend, file);
        }
      }}
      className="rounded-2xl bg-panel/90 p-3.5 ring-1 ring-ink/10 outline-none"
    >
      <div className="flex items-center gap-2">
        <Users size={15} className="text-accent" />
        <h3 className="text-[13px] font-semibold text-ink">Arkadaşlarım</h3>
        <span className="ml-auto text-[11px] text-inkmuted">
          {friends.length} kişi
        </span>
      </div>

      <form onSubmit={handleAdd} className="mt-2.5 flex flex-col gap-1.5">
        <div className="flex gap-1.5">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="CRK-XXXX-XXXX"
            aria-label="Arkadaş kimlik kodu"
            data-friend-code-input
            className="h-8 min-w-0 flex-1 rounded-lg bg-ink/6 px-2.5 font-mono text-[11.5px] text-ink outline-none ring-1 ring-transparent focus:ring-accent/40"
          />
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Takma ad"
            aria-label="Takma ad"
            data-friend-name-input
            className="h-8 w-28 rounded-lg bg-ink/6 px-2.5 text-[11.5px] text-ink outline-none ring-1 ring-transparent focus:ring-accent/40"
          />
        </div>
        {error && (
          <p className="text-[11px] text-[#b4232c]">{error}</p>
        )}
        <button
          type="submit"
          data-friend-add-btn
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-accent/15 text-[12px] font-semibold text-accent transition hover:bg-accent/25"
        >
          <UserPlus size={13} />
          Arkadaş Ekle
        </button>
      </form>

      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file && activeFriendRef.current) {
            onSendFile(activeFriendRef.current, file);
          }
        }}
      />

      {friends.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {friends.map((friend) => (
            <div
              key={friend.id}
              data-friend-row={friend.code}
              tabIndex={0}
              onFocus={() => setSelectedFriendId(friend.id)}
              onClick={() => setSelectedFriendId(friend.id)}
              onKeyDown={(event) => {
                if (event.target === event.currentTarget && ["Enter", " "].includes(event.key)) {
                  event.preventDefault();
                  setSelectedFriendId(friend.id);
                }
              }}
              onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); }}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setSelectedFriendId(friend.id);
                const file = event.dataTransfer.files?.[0];
                if (file) onSendFile(friend, file);
              }}
              className={`flex items-center gap-2 rounded-xl px-2.5 py-2 transition ${
                selectedFriendId === friend.id
                  ? "bg-accent/10 ring-1 ring-accent/30"
                  : "bg-ink/4 hover:bg-ink/8"
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold text-ink">
                  {friend.name}
                </p>
                <p className="truncate font-mono text-[10px] text-inkmuted">
                  {friend.code}
                </p>
              </div>
              <button
                type="button"
                title="Sesli Ara"
                aria-label={`${friend.name} sesli ara`}
                onClick={(e) => {
                  e.stopPropagation();
                  onVoiceCall(friend);
                }}
                className="grid h-7 w-7 place-items-center rounded-lg bg-ink/6 text-ink transition hover:bg-accent/20 hover:text-accent"
              >
                <Mic size={13} />
              </button>
              <button
                type="button"
                title="Ortak Tarayıcıya Davet Et"
                aria-label={`${friend.name} ortak tarayıcıya davet et`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCoBrowseInvite(friend);
                }}
                className="grid h-7 w-7 place-items-center rounded-lg bg-ink/6 text-ink transition hover:bg-accent/20 hover:text-accent"
              >
                <Monitor size={13} />
              </button>
              <button
                type="button"
                title="Dosya Gönder (veya sürükle / Ctrl+V)"
                aria-label={`${friend.name} dosya gönder`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedFriendId(friend.id);
                  activeFriendRef.current = friend;
                  fileInputRef.current?.click();
                }}
                className="grid h-7 w-7 place-items-center rounded-lg bg-ink/6 text-ink transition hover:bg-accent/20 hover:text-accent"
              >
                <FolderUp size={13} />
              </button>
              <button
                type="button"
                title="Arkadaşı Sil"
                aria-label={`${friend.name} sil`}
                onClick={(e) => {
                  e.stopPropagation();
                  setFriends(removeFriend(friends, friend.id));
                  if (selectedFriendId === friend.id) setSelectedFriendId(null);
                }}
                className="grid h-7 w-7 place-items-center rounded-lg text-inkmuted transition hover:bg-[#f6e2e2] hover:text-[#7a1d24]"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
