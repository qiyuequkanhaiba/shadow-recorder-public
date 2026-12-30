import React, { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import styles from './HistoryExportMenu.module.css';

export type HistoryExportMenuProps = {
  disabled?: boolean;
  isExporting?: boolean;
  hasSegment?: boolean;
  segmentLabel?: string;
  rangeHint?: string;
  variant?: 'primary' | 'ghost';
  onExportAll: () => void;
  onExportSegment?: () => void;
  onExportDefectPack?: () => void;
  onExportReport?: () => void;
  onExportPdf?: () => void;
  onOpenRepro?: () => void;
};

export function HistoryExportMenu({
  disabled,
  isExporting,
  hasSegment,
  segmentLabel = '导出时间轴选区',
  rangeHint,
  variant = 'ghost',
  onExportAll,
  onExportSegment,
  onExportDefectPack,
  onExportReport,
  onExportPdf,
  onOpenRepro,
}: HistoryExportMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<(HTMLButtonElement | null)[]>([]);

  const closeMenu = useCallback(() => {
    setIsOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (isOpen) {
      itemsRef.current[0]?.focus();
    }
  }, [isOpen]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu();
      return;
    }
    const items = itemsRef.current.filter((item): item is HTMLButtonElement => item !== null && !item.disabled);
    if (items.length === 0) return;
    const currentIndex = items.findIndex((item) => item === document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    }
  };

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        isOpen &&
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  let itemIdx = 0;

  return (
    <div className={styles.menuWrapper} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        className={clsx(styles.triggerBtn, variant === 'primary' && styles.triggerPrimary)}
        disabled={disabled || isExporting}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        title="导出会话、选区或报告"
      >
        <span>{isExporting ? '导出中…' : '导出'}</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>

      {isOpen ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label="导出选项"
          className={styles.menuDropdown}
        >
          <button
            ref={(el) => { itemsRef.current[itemIdx++] = el; }}
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => { closeMenu(); onExportAll(); }}
          >
            <span>导出整场会话</span>
            <span className={styles.menuMeta}>ZIP</span>
          </button>

          {hasSegment && onExportSegment ? (
            <button
              ref={(el) => { itemsRef.current[itemIdx++] = el; }}
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={() => { closeMenu(); onExportSegment(); }}
            >
              <span>{segmentLabel}</span>
              {rangeHint ? <span className={styles.menuMeta}>{rangeHint}</span> : null}
            </button>
          ) : null}

          {onExportDefectPack ? (
            <button
              ref={(el) => { itemsRef.current[itemIdx++] = el; }}
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={() => { closeMenu(); onExportDefectPack(); }}
            >
              <span>导出缺陷证据包</span>
              <span className={styles.menuMeta}>Pack</span>
            </button>
          ) : null}

          {(onExportReport || onExportPdf) ? <div className={styles.menuDivider} /> : null}

          {onExportReport ? (
            <button
              ref={(el) => { itemsRef.current[itemIdx++] = el; }}
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={() => { closeMenu(); onExportReport(); }}
            >
              <span>导出离线 HTML 报告</span>
              <span className={styles.menuMeta}>HTML</span>
            </button>
          ) : null}

          {onExportPdf ? (
            <button
              ref={(el) => { itemsRef.current[itemIdx++] = el; }}
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={() => { closeMenu(); onExportPdf(); }}
            >
              <span>导出 PDF 报告</span>
              <span className={styles.menuMeta}>PDF</span>
            </button>
          ) : null}

          {onOpenRepro ? (
            <>
              <div className={styles.menuDivider} />
              <button
                ref={(el) => { itemsRef.current[itemIdx++] = el; }}
                type="button"
                role="menuitem"
                className={clsx(styles.menuItem, styles.menuAccent)}
                onClick={() => { closeMenu(); onOpenRepro(); }}
              >
                <span>生成复现步骤…</span>
                <span className={styles.menuMeta}>模板</span>
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
