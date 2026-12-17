"use client";

import { useEffect, useRef, useState } from "react";
import Cropper, { type Area, type MediaSize } from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";
import { Check } from "lucide-react";
import { toast } from "sonner";
import {
  ASPECTO_FORMATO_LOGO,
  formatoInicialLogo,
  gerarArquivoLogoRecortada,
  gerarPreviaLogoRecortada,
  type AreaRecorteLogo,
  type FormatoLogo,
} from "../../lib/logo-recorte";

const FORMATOS: { valor: FormatoLogo; rotulo: string; descricao: string }[] = [
  {
    valor: "larga",
    rotulo: "Larga",
    descricao: "Formato do cabeçalho dos PDFs (recibos e relatórios)",
  },
  {
    valor: "quadrada",
    rotulo: "Quadrada",
    descricao: "",
  },
];

/**
 * Modal de recorte da logo, aberto ao escolher o arquivo em
 * Configurações e antes de qualquer envio. Arrastar posiciona, o
 * controle de zoom (ou a pinça no celular) aproxima. Como a logo é
 * exibida em dois formatos — larga no cabeçalho dos PDFs (até
 * 120×36pt) e quadrada na prévia de Configurações (48×48px) — o
 * modal oferece os dois formatos e mostra a prévia nos dois lugares.
 * Confirmar gera o PNG recortado no navegador (transparência
 * preservada) e entrega para o upload atual; cancelar/ESC fecha sem
 * enviar nada (ESC e clique fora são do ModalHost).
 */
export function LogoRecorteModal({
  arquivo,
  nomeConsultorio,
  onConfirmar,
  onCancelar,
}: {
  arquivo: File;
  /** Nome exibido na prévia do cabeçalho do PDF. */
  nomeConsultorio?: string;
  onConfirmar: (arquivoRecortado: File) => void;
  onCancelar: () => void;
}) {
  // A URL do objeto nasce e morre dentro do efeito: criar no useMemo e
  // revogar na limpeza quebrava a imagem na remontagem do React
  // (StrictMode em desenvolvimento) — a limpeza revogava a URL e a
  // remontagem reusava a mesma, já inválida, e a tela de corte abria
  // sem imagem. No efeito, cada montagem cria a sua URL.
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(arquivo);
    setImageSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);

  const [formato, setFormato] = useState<FormatoLogo>("quadrada");
  const formatoEscolhidoRef = useRef(false);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [areaPixels, setAreaPixels] = useState<AreaRecorteLogo | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);

  function aoCarregarImagem(media: MediaSize) {
    // O formato inicial segue o formato da imagem (larga ou quadrada),
    // a menos que a pessoa já tenha trocado manualmente.
    if (!formatoEscolhidoRef.current) {
      setFormato(formatoInicialLogo(media.naturalWidth, media.naturalHeight));
    }
  }

  function trocarFormato(novoFormato: FormatoLogo) {
    formatoEscolhidoRef.current = true;
    setFormato(novoFormato);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
  }

  // Prévia do recorte atual, com uma pequena espera para não gerar
  // imagem a cada pixel arrastado.
  useEffect(() => {
    if (!areaPixels || !imageSrc) return;
    let cancelado = false;
    const timer = setTimeout(() => {
      gerarPreviaLogoRecortada(imageSrc, areaPixels)
        .then((dataUrl) => {
          if (!cancelado) setPrevia(dataUrl);
        })
        .catch(() => {
          // Prévia é só conferência: se falhar, o recorte continua.
        });
    }, 200);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [imageSrc, areaPixels]);

  async function confirmar() {
    if (!areaPixels || !imageSrc || gerando) return;
    setGerando(true);
    try {
      const arquivoRecortado = await gerarArquivoLogoRecortada(
        imageSrc,
        areaPixels,
      );
      onConfirmar(arquivoRecortado);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : "Não foi possível recortar a logo.",
      );
      setGerando(false);
    }
  }

  return (
    <div>
      <h2 className="section-title pr-8">Recortar logo</h2>
      <p className="section-subtitle mb-5">
        Arraste a imagem para posicionar e ajuste o zoom (no celular, use a
        pinça). Confira abaixo como ela fica nos PDFs e em Configurações
        antes de enviar.
      </p>

      <div className="mb-5">
        <div className="mb-2 text-[11px] font-semibold text-[var(--ink)]">
          Formato do recorte
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Formato do recorte">
          {FORMATOS.map((opcao) => {
            const selecionado = formato === opcao.valor;
            return (
              <button
                key={opcao.valor}
                type="button"
                aria-pressed={selecionado}
                title={opcao.descricao}
                onClick={() => trocarFormato(opcao.valor)}
                className={
                  selecionado
                    ? "rounded-lg bg-[var(--green)] px-3 py-2 text-[11px] font-semibold text-[var(--on-green)]"
                    : "btn-secondary"
                }
              >
                {opcao.rotulo}
              </button>
            );
          })}
        </div>
        {FORMATOS.find((opcao) => opcao.valor === formato)?.descricao ? (
          <p className="mt-2 text-[11px] text-[var(--muted)]">
            {FORMATOS.find((opcao) => opcao.valor === formato)?.descricao}.
          </p>
        ) : null}
      </div>

      <div
        className="relative mb-5 h-[300px] w-full overflow-hidden rounded-xl border border-[var(--line)] sm:h-[340px]"
        style={{
          // Xadrez claro atrás da imagem: mostra a transparência do PNG
          // e aproxima o fundo branco dos PDFs.
          background:
            "repeating-conic-gradient(#e3e8e3 0% 25%, #ffffff 0% 50%) 50% / 16px 16px",
        }}
      >
        {imageSrc && (
        <Cropper
          image={imageSrc}
          crop={crop}
          zoom={zoom}
          aspect={ASPECTO_FORMATO_LOGO[formato]}
          minZoom={1}
          maxZoom={3}
          showGrid={false}
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onMediaLoaded={aoCarregarImagem}
          onCropComplete={(_area: Area, areaEmPixels: Area) =>
            setAreaPixels(areaEmPixels)
          }
          style={{
            cropAreaStyle: { border: "2px solid var(--green)" },
          }}
        />
        )}
      </div>

      <div className="mb-5 flex items-center gap-3">
        <label
          htmlFor="logo-recorte-zoom"
          className="text-[11px] font-semibold text-[var(--ink)]"
        >
          Zoom
        </label>
        <input
          id="logo-recorte-zoom"
          type="range"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(event) => setZoom(Number(event.target.value))}
          className="min-w-0 flex-1"
          style={{ accentColor: "var(--green)" }}
        />
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-[1fr_auto]">
        <div>
          <div className="mb-2 text-[11px] font-semibold text-[var(--ink)]">
            Nos PDFs (recibos e relatórios)
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-white px-3 py-2.5">
            <div className="min-w-0">
              <div className="truncate text-[12px] font-semibold text-slate-800">
                {nomeConsultorio || "Seu nome"}
              </div>
              <div className="text-[11px] text-slate-500">Nutricionista</div>
            </div>
            {previa ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previa}
                alt="Prévia da logo no cabeçalho do PDF"
                className="h-9 max-w-[120px] shrink-0 object-contain"
              />
            ) : (
              <span className="text-[11px] text-slate-400">…</span>
            )}
          </div>
        </div>
        <div>
          <div className="mb-2 text-[11px] font-semibold text-[var(--ink)]">
            Em Configurações
          </div>
          {previa ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previa}
              alt="Prévia da logo em Configurações"
              className="h-12 w-12 rounded-lg border border-[var(--line)] bg-[var(--panel)] object-contain"
            />
          ) : (
            <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-[var(--line)] text-[11px] text-[var(--muted)]">
              …
            </span>
          )}
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCancelar}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
          onClick={confirmar}
          disabled={!areaPixels || gerando}
        >
          <Check size={14} />
          {gerando ? "Preparando logo…" : "Usar esta logo"}
        </button>
      </div>
    </div>
  );
}
