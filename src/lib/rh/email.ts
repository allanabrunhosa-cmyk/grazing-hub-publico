import "server-only";
import nodemailer from "nodemailer";
import { configuracaoEnvioEmail } from "@/lib/recuperacao-senha/email";

const escapar = (texto: string) => texto.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Origem pública configurada do HUB; null quando o envio de e-mail não está configurado. */
export async function origemPublicaRh() { return (await configuracaoEnvioEmail())?.origem ?? null; }

async function enviar(destinatario: string, assunto: string, paragrafos: string[], link?: { rotulo: string; url: string }) {
  const config = await configuracaoEnvioEmail();
  if (!config) throw new Error("Envio de e-mail não configurado.");
  const transporte = nodemailer.createTransport({ host: config.host, port: config.port, secure: config.port === 465, requireTLS: true, auth: { user: config.user, pass: config.pass }, tls: { minVersion: "TLSv1.2" },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000, dnsTimeout: 10000, disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false });
  try {
    const resultado = await transporte.sendMail({ from: { name: "Grazing Table & Co", address: config.from }, to: destinatario, subject: assunto,
      text: [...paragrafos, ...(link ? [link.url] : [])].join("\n\n"),
      html: `<div style="background:#f1f5f9;padding:32px 16px;font-family:Arial,sans-serif;color:#16314d"><div style="max-width:480px;margin:auto;background:white;padding:32px;border-radius:20px">${paragrafos.map(p => `<p style="line-height:1.5">${escapar(p)}</p>`).join("")}${link ? `<p style="margin:24px 0"><a href="${escapar(link.url)}" style="background:#0b63d6;color:white;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">${escapar(link.rotulo)}</a></p>` : ""}</div></div>` });
    if (!resultado.accepted.length) throw new Error("Mensagem não aceita pelo serviço de e-mail.");
  } finally { transporte.close(); }
}

/** O fragmento (#) fica no navegador e não é enviado em URLs de requisição nem no Referer. */
export const urlDaAdmissao = (origem: string, token: string) => `${origem}/admissao#${token}`;

export async function enviarLinkAdmissao(destinatario: string, primeiroNome: string, token: string) {
  const origem = await origemPublicaRh();
  if (!origem) throw new Error("Envio de e-mail não configurado.");
  await enviar(destinatario, "Complete sua admissão — Grazing Table & Co", [
    `Olá, ${primeiroNome}!`, "Para concluir sua admissão, preencha seus dados e envie as fotos dos documentos pelo link abaixo. Dá para fazer tudo pelo celular e o preenchimento é salvo automaticamente.",
    "O link é pessoal, vale por 7 dias e não deve ser compartilhado. Se você não esperava esta mensagem, ignore-a.",
  ], { rotulo: "Preencher minha admissão", url: urlDaAdmissao(origem, token) });
}

export const urlDaRescisao = (origem: string, token: string) => `${origem}/receber-rescisao#${token}`;

export async function enviarLinkRescisao(destinatario: string, primeiroNome: string, token: string) {
  const origem = await origemPublicaRh();
  if (!origem) throw new Error("Envio de e-mail não configurado.");
  await enviar(destinatario, "Documentos da sua rescisão — Grazing Table & Co", [
    `Olá, ${primeiroNome}.`, "Os documentos da sua rescisão estão disponíveis no link abaixo. Para abrir, confirme seu CPF e o código que enviaremos para este e-mail.",
    "O link é pessoal, vale por 14 dias e não deve ser compartilhado. Confirmar o recebimento não significa concordar com os valores.",
  ], { rotulo: "Ver meus documentos", url: urlDaRescisao(origem, token) });
}

export async function enviarCodigoRescisao(destinatario: string, primeiroNome: string, codigo: string) {
  await enviar(destinatario, "Seu código de confirmação — Grazing Table & Co", [
    `Olá, ${primeiroNome}.`, `Seu código de confirmação é ${codigo}. Ele vale por 15 minutos.`, "Se você não pediu este código, ignore esta mensagem e avise o RH.",
  ]);
}
