'use client';

import { TERMO_SECOES } from '@salgaapp/shared';
import { EMAIL_SUPORTE } from '../lib/email-suporte';

/**
 * Texto do termo vigente (shared), igual no modal de consentimento,
 * na aba "Termos e direitos" e no PDF. O contato do encarregado
 * (AxiosLab) é o e-mail de suporte, mostrado aqui porque o texto do
 * shared não conhece a variável de ambiente do web.
 */
export function TermoLgpdTexto() {
  return (
    <div>
      {TERMO_SECOES.map((secao) => (
        <div key={secao.titulo} className="mb-5">
          <h3 className="text-[13px] font-bold text-[var(--ink)]">
            {secao.titulo}
          </h3>
          {secao.paragrafos.map((paragrafo) => (
            <p
              key={paragrafo.slice(0, 40)}
              className="mt-2 text-[12px] leading-5 text-[var(--ink-soft)]"
            >
              {paragrafo.split("AxiosLab").map((parte, indice, partes) => (
                <span key={indice}>
                  {parte}
                  {indice < partes.length - 1 && (
                    <a
                      href="https://axioslab.com.br"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--green-text)] underline"
                    >
                      AxiosLab
                    </a>
                  )}
                </span>
              ))}
            </p>
          ))}
        </div>
      ))}
      <p className="text-[12px] leading-5 text-[var(--ink-soft)]">
        Encarregado de proteção de dados:{" "}
        <a
          href="https://axioslab.com.br"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[var(--green-text)] underline"
        >
          AxiosLab
        </a>{" "}
        —{" "}
        <a
          href={`mailto:${EMAIL_SUPORTE}`}
          className="font-semibold text-[var(--green-text)] underline"
        >
          {EMAIL_SUPORTE}
        </a>
        .
      </p>
    </div>
  );
}
