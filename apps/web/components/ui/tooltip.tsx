"use client";

import {
  useState,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type TooltipPosition = "top" | "bottom" | "left" | "right";

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  position?: TooltipPosition;
  className?: string;
  /**
   * Desligado, nunca mostra — mas mantém a mesma estrutura no DOM.
   * A sidebar usa isso expandida (rótulo visível, sem tooltip) para o
   * botão de recolher não remontar ao alternar e perder o foco do
   * teclado.
   */
  disabled?: boolean;
}

export function Tooltip({
  content,
  children,
  position = "top",
  className = "",
  disabled = false,
}: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [coordinates, setCoordinates] = useState({ top: 0, left: 0 });

  // Raiz do portal DENTRO da área logada (mesmo motivo do ModalHost:
  // o portal para document.body escapava de .app-theme e o tooltip
  // abria claro no dark mode). O tooltip é position: fixed com
  // coordenadas da viewport, e nenhum ancestral tem transform/filter,
  // então o posicionamento não muda.
  const portalRootRef = useRef<HTMLSpanElement | null>(null);
  const [portalRoot, setPortalRoot] = useState<HTMLSpanElement | null>(null);

  useEffect(() => {
    setMounted(true);
    setPortalRoot(portalRootRef.current);
  }, []);

  useEffect(() => {
    if (!visible || !triggerRef.current || !tooltipRef.current) return;

    const updatePosition = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      const tooltip = tooltipRef.current?.getBoundingClientRect();

      if (!trigger || !tooltip) return;

      const gap = 8;
      let top = 0;
      let left = 0;

      switch (position) {
        case "top":
          top = trigger.top - tooltip.height - gap;
          left = trigger.left + trigger.width / 2 - tooltip.width / 2;
          break;
        case "bottom":
          top = trigger.bottom + gap;
          left = trigger.left + trigger.width / 2 - tooltip.width / 2;
          break;
        case "left":
          top = trigger.top + trigger.height / 2 - tooltip.height / 2;
          left = trigger.left - tooltip.width - gap;
          break;
        case "right":
          top = trigger.top + trigger.height / 2 - tooltip.height / 2;
          left = trigger.right + gap;
          break;
      }

      // Mantém o tooltip dentro da viewport.
      left = Math.max(8, Math.min(left, window.innerWidth - tooltip.width - 8));
      top = Math.max(8, Math.min(top, window.innerHeight - tooltip.height - 8));

      setCoordinates({ top, left });
    };

    updatePosition();

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [visible, position, content]);

  return (
    <>
      <span ref={portalRootRef} />
      <span
        ref={triggerRef}
        className={`inline-flex ${className}`}
        onMouseEnter={() => !disabled && setVisible(true)}
        onMouseLeave={() => setVisible(false)}
        onFocus={() => !disabled && setVisible(true)}
        onBlur={() => setVisible(false)}
      >
        {children}
      </span>

      {mounted &&
        portalRoot &&
        visible &&
        !disabled &&
        createPortal(
          <span
            ref={tooltipRef}
            role="tooltip"
            style={{
              position: "fixed",
              top: coordinates.top,
              left: coordinates.left,
              visibility:
                coordinates.top === 0 && coordinates.left === 0
                  ? "hidden"
                  : "visible",
            }}
            className="z-[9999] w-max max-w-64 rounded-md border border-[var(--line)] bg-[var(--ink)] px-2 py-2 text-center text-xs font-medium text-[var(--panel)]"
          >
            {content}
          </span>,
          portalRoot
        )}
    </>
  );
}