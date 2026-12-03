import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from "react";
import { CATEGORY_ORDER, assetMatchesQuery, assetsForPicker, type LibraryAsset } from "../assets/library.ts";
import { loadOnlineIcon, searchOnlineIcons, type OnlineIcon } from "../assets/online.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ALL = "全部";

interface AssetLibraryProps {
  open: boolean;
  beatLabel: string;
  canAdd: boolean;
  onClose: () => void;
  onAdd: (assetId: string) => void;
  onAddOnline: (asset: LibraryAsset) => void;
  onInsertImage: () => void;
}

export function AssetLibrary({ open, beatLabel, canAdd, onClose, onAdd, onAddOnline, onInsertImage }: AssetLibraryProps) {
  const [query, setQuery] = useState("");
  const [online, setOnline] = useState(false);
  const [onlineIcons, setOnlineIcons] = useState<OnlineIcon[]>([]);
  const [onlineMessage, setOnlineMessage] = useState("");
  const [category, setCategory] = useState(ALL);
  const [width, setWidth] = useState(380);
  const searchRef = useRef<HTMLInputElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);

  const assets = useMemo(() => assetsForPicker(), []);
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const asset of assets) counts.set(asset.category, (counts.get(asset.category) ?? 0) + 1);
    const known = new Set<string>(CATEGORY_ORDER);
    const ordered = [
      ...CATEGORY_ORDER.filter((item) => counts.has(item)),
      ...[...counts.keys()].filter((item) => !known.has(item)),
    ];
    return ordered.map((item) => ({ id: item, count: counts.get(item) ?? 0 }));
  }, [assets]);

  const queried = useMemo(() => assets.filter((asset) => assetMatchesQuery(asset, query)), [assets, query]);
  const inCategory = useMemo(
    () => queried.filter((asset) => category === ALL || asset.category === category),
    [category, queried],
  );
  const broadened = query.trim().length > 0 && inCategory.length === 0 && queried.length > 0;
  const visible = broadened ? queried : inCategory;

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
  }, [open]);

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [query, category]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (query.trim()) {
        setQuery("");
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, query]);

  useEffect(() => {
    if (!open || !online || !query.trim()) {
      setOnlineIcons([]);
      setOnlineMessage("");
      return;
    }
    const controller = new AbortController();
    setOnlineMessage("正在搜索…");
    const timer = window.setTimeout(() => {
      searchOnlineIcons(query, controller.signal).then((icons) => {
        setOnlineIcons(icons);
        setOnlineMessage(icons.length ? "" : "没有结果。可以尝试英文词或更简单的中文词。");
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) setOnlineMessage(error instanceof Error ? error.message : "搜索失败");
      });
    }, 350);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [open, online, query]);

  async function addOnline(icon: OnlineIcon) {
    try {
      setOnlineMessage("正在添加…");
      onAddOnline(await loadOnlineIcon(icon));
      setOnlineMessage("");
    } catch (error) {
      setOnlineMessage(error instanceof Error ? error.message : "添加失败");
    }
  }

  function resizeFrom(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const handle = event.currentTarget;
    const startX = event.clientX;
    const startWidth = panelRef.current?.getBoundingClientRect().width ?? width;
    handle.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => {
      const parent = panelRef.current?.parentElement?.clientWidth ?? 720;
      const max = Math.max(300, parent - 48);
      const value = Math.round(startWidth + next.clientX - startX);
      setWidth(Math.min(max, Math.max(280, value)));
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  }

  return (
    <div
      ref={panelRef}
      className={`absolute inset-y-0 left-0 z-20 flex max-w-[calc(100%-3rem)] flex-col border-r border-border bg-card text-card-foreground shadow-[8px_0_28px_rgba(36,28,22,0.14)] transition-transform duration-200 ${
        open ? "translate-x-0" : "pointer-events-none -translate-x-full"
      }`}
      style={{ width }}
      inert={!open}
      aria-hidden={!open}
    >
      <div className="space-y-2 border-b border-border px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">素材</h2>
          <Button variant="ghost" size="sm" onClick={onClose}>
            关闭
          </Button>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          点缩略图添加素材，也可以拖动本地素材到画布。
        </p>
        <Input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索素材，例如钱包、出租车、合同"
          aria-label="搜索素材"
        />
        <div className="flex gap-2">
          <Button variant={!online ? "default" : "outline"} size="sm" onClick={() => setOnline(false)}>本地素材</Button>
          <Button variant={online ? "default" : "outline"} size="sm" onClick={() => setOnline(true)}>在线线稿</Button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="sm" onClick={onInsertImage} disabled={!canAdd}>
            插入图片
          </Button>
          <span className="text-[11px] text-muted-foreground">{online ? onlineIcons.length : visible.length} 个</span>
        </div>
      </div>
      <div className="flex min-h-0 flex-1">
        {!online ? <nav className="w-[7.7rem] shrink-0 overflow-auto border-r border-border py-1" aria-label="素材分类">
          <CategoryButton active={category === ALL} count={assets.length} onClick={() => setCategory(ALL)}>
            全部
          </CategoryButton>
          {categories.map((item) => (
            <CategoryButton key={item.id} active={category === item.id} count={item.count} onClick={() => setCategory(item.id)}>
              {item.id}
            </CategoryButton>
          ))}
        </nav> : null}
        <div ref={scrollerRef} className="min-w-0 flex-1 overflow-auto p-2">
          {online ? (
            <>
              <p className="mb-2 text-xs text-muted-foreground">Lucide 线稿 · 网络搜索 · 添加后保存在项目中</p>
              {onlineMessage ? <p className="py-2 text-xs text-muted-foreground">{onlineMessage}</p> : null}
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.4rem,1fr))] gap-1.5">
                {onlineIcons.map((icon) => <li key={icon.id}><button type="button" disabled={!canAdd}
                  onClick={() => void addOnline(icon)} title={icon.label}
                  className="flex w-full flex-col items-center gap-1 rounded-md border border-transparent p-2 hover:border-border hover:bg-secondary/80 disabled:opacity-45">
                  <img src={`https://api.iconify.design/${icon.id.replace(":", "/")}.svg`} alt="" className="h-12 w-12" />
                  <span className="w-full truncate text-center text-[11px]">{icon.label}</span>
                </button></li>)}
              </ul>
            </>
          ) : <>{broadened ? (
            <p className="px-1 pb-2 text-[11px] leading-relaxed text-muted-foreground">这个分类里没有，下面是全库搜到的。</p>
          ) : null}
          {visible.length === 0 ? (
            <p className="px-1 py-6 text-sm text-muted-foreground">没有对上的素材。</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.4rem,1fr))] gap-1.5">
              {visible.map((asset) => (
                <li key={asset.id}>
                  <button
                    type="button"
                    title={asset.name}
                    draggable={canAdd}
                    disabled={!canAdd}
                    className="flex w-full flex-col items-center gap-1 rounded-md border border-transparent px-1 py-1.5 text-foreground hover:border-border hover:bg-secondary/80 disabled:opacity-45"
                    onDragStart={(event) => startDrag(event, asset.id, dragged)}
                    onDragEnd={() => {
                      window.setTimeout(() => {
                        dragged.current = false;
                      }, 0);
                    }}
                    onClick={() => {
                      if (dragged.current) return;
                      onAdd(asset.id);
                    }}
                  >
                    <StrokeThumb asset={asset} />
                    <span className="w-full truncate text-center text-[11px] leading-tight">{asset.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}</>}
        </div>
      </div>
      <p className="truncate border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">
        {canAdd ? `添加到：${beatLabel}` : "先在左边点一句，再加素材。"}
      </p>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="拖动调整素材面板宽度"
        className="absolute inset-y-0 -right-1 w-2 cursor-ew-resize"
        onPointerDown={resizeFrom}
      />
    </div>
  );
}

function CategoryButton({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count: number;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={`flex w-full items-baseline justify-between gap-1 px-2 py-1.5 text-left text-[12px] leading-none ${
        active ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:bg-secondary/60"
      }`}
    >
      <span className="whitespace-nowrap">{children}</span>
      <span className="shrink-0 text-[10px] tabular-nums">{count}</span>
    </button>
  );
}

function StrokeThumb({ asset }: { asset: LibraryAsset }) {
  return (
    <svg viewBox={`0 0 ${asset.viewBox} ${asset.viewBox}`} className="h-14 w-full" aria-hidden="true">
      {asset.paths.map((d, index) => (
        <path
          key={`${asset.id}-${index}`}
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth={asset.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

function startDrag(event: DragEvent<HTMLButtonElement>, assetId: string, dragged: { current: boolean }) {
  dragged.current = true;
  event.dataTransfer.setData("application/x-inkboard-asset", assetId);
  event.dataTransfer.setData("text/plain", assetId);
  event.dataTransfer.effectAllowed = "copy";
}
