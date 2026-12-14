"use strict";
/**
 * Provedores de IA do Laboratório (docs/LABORATORIO.md, etapa 2).
 *
 * Cadastro = o `providers.ts` do Lexio, como é (rótulos, passos, endereço,
 * formato da chave e modelos iniciais), mais o Personalizado do cofrito
 * (qualquer servidor compatível com a API da OpenAI). Nenhum vem ligado nem é
 * recomendado: só existe para o órgão o provedor que tem chave (do órgão, ou da
 * plataforma com autorização expressa do super-admin) e modelo no catálogo.
 *
 * Tudo aqui é puro (sem Firestore nem rede) e testado em test/labProvedores.test.js.
 * Preços em US$ por milhão de tokens.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.diaDe = exports.mesDe = exports.modeloDoCadastro = exports.idDireto = exports.soLote = exports.custoBrl = exports.custoUsd = exports.fatoresCache = exports.finalDaChave = exports.DONO_PLATAFORMA = exports.CAPACIDADES = exports.residenciaDe = exports.NOME_RESIDENCIA = exports.RESIDENCIAS = exports.servidorDoOrgao = exports.NOME_PAIS = exports.TRATAMENTO = exports.ORDEM_PROVEDORES = exports.PROVEDORES = exports.Invalido = exports.RECURSOS = void 0;
exports.noBrasil = noBrasil;
exports.recusaResidencia = recusaResidencia;
exports.limparChave = limparChave;
exports.semChave = semChave;
exports.ipPrivado = ipPrivado;
exports.validarUrl = validarUrl;
exports.limparModelo = limparModelo;
exports.normalizarModelos = normalizarModelos;
exports.resolverFonte = resolverFonte;
exports.limparOrcamento = limparOrcamento;
exports.motivoSemOrcamento = motivoSemOrcamento;
exports.avisosCruzados = avisosCruzados;
const labNotasModelos_1 = require("./labNotasModelos");
exports.RECURSOS = ['ferramentas', 'raciocinio', 'json'];
/** Dado inválido vindo da tela (a function devolve como invalid-argument). */
class Invalido extends Error {
}
exports.Invalido = Invalido;
exports.PROVEDORES = {
    openrouter: {
        id: "openrouter", nome: "OpenRouter", formato: "openai",
        descricao: "Roteador unificado com centenas de modelos (Claude, GPT, Gemini, Llama…).",
        onde_obter: "https://openrouter.ai/settings/keys", prefixo: "sk-or-v1-",
        passos: ["Crie uma conta em openrouter.ai", "Vá em Settings → Keys", "Crie uma nova chave e cole aqui"],
        base_url: "https://openrouter.ai/api/v1", lista_url: "https://openrouter.ai/api/v1/models", lista_formato: "openrouter",
        capacidades: ["texto", "imagem", "audio"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [],
    },
    anthropic: {
        id: "anthropic", nome: "Anthropic", formato: "anthropic",
        descricao: "Família Claude direto da Anthropic — Sonnet, Opus, Haiku.",
        onde_obter: "https://console.anthropic.com/settings/keys", prefixo: "sk-ant-",
        passos: ["Crie uma conta em console.anthropic.com", "Acesse Settings → API Keys → Create Key", "Copie a chave (sk-ant-...) e cole aqui"],
        base_url: "https://api.anthropic.com/v1", lista_url: "https://api.anthropic.com/v1/models", lista_formato: "anthropic",
        capacidades: ["texto", "imagem"],
        auth_cabecalho: "x-api-key", auth_prefixo: "",
        modelos: [
            { "id": "claude-opus-4-7-20250514", "nome": "Claude Opus 4.7", "contexto": 200000, "entrada": 15, "saida": 75, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "claude-sonnet-4-6-20250514", "nome": "Claude Sonnet 4.6", "contexto": 200000, "entrada": 3, "saida": 15, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "claude-haiku-4-5-20251001", "nome": "Claude Haiku 4.5", "contexto": 200000, "entrada": 0.8, "saida": 4, "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "claude-3-5-sonnet-latest", "nome": "Claude 3.5 Sonnet", "contexto": 200000, "entrada": 3, "saida": 15, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "claude-3-5-haiku-latest", "nome": "Claude 3.5 Haiku", "contexto": 200000, "entrada": 0.8, "saida": 4, "capacidades": ["texto"], "nivel": "rapido" },
        ],
    },
    openai: {
        id: "openai", nome: "OpenAI", formato: "openai",
        descricao: "GPT-4.1, o-series, GPT-4o e modelos de imagem/áudio direto da OpenAI.",
        onde_obter: "https://platform.openai.com/api-keys", prefixo: "sk-",
        passos: ["Crie uma conta em platform.openai.com", "Acesse API Keys → Create new secret key", "Copie a chave (sk-...) e cole aqui"],
        base_url: "https://api.openai.com/v1", lista_url: "https://api.openai.com/v1/models", lista_formato: "openai",
        capacidades: ["texto", "imagem", "audio"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "gpt-4.1", "nome": "GPT-4.1", "contexto": 1000000, "entrada": 2, "saida": 8, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "gpt-4.1-mini", "nome": "GPT-4.1 Mini", "contexto": 1000000, "entrada": 0.4, "saida": 1.6, "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "gpt-4.1-nano", "nome": "GPT-4.1 Nano", "contexto": 1000000, "entrada": 0.1, "saida": 0.4, "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "gpt-4o", "nome": "GPT-4o", "contexto": 128000, "entrada": 2.5, "saida": 10, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "gpt-4o-mini", "nome": "GPT-4o Mini", "contexto": 128000, "entrada": 0.15, "saida": 0.6, "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "gpt-4o-transcribe", "nome": "GPT-4o Transcribe", "capacidades": ["audio"], "nivel": "equilibrado" },
            { "id": "gpt-4o-mini-transcribe", "nome": "GPT-4o Mini Transcribe", "capacidades": ["audio"], "nivel": "rapido" },
            { "id": "whisper-1", "nome": "Whisper 1", "capacidades": ["audio"], "nivel": "rapido" },
            { "id": "o3", "nome": "o3", "contexto": 200000, "entrada": 10, "saida": 40, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "o4-mini", "nome": "o4-mini", "contexto": 200000, "entrada": 1.1, "saida": 4.4, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "gpt-image-1", "nome": "GPT Image 1", "capacidades": ["imagem"], "nivel": "equilibrado" },
            { "id": "tts-1-hd", "nome": "TTS 1 HD", "capacidades": ["audio"], "nivel": "equilibrado" },
            { "id": "tts-1", "nome": "TTS 1", "capacidades": ["audio"], "nivel": "rapido" },
        ],
    },
    google: {
        id: "google", nome: "Google AI", formato: "openai",
        descricao: "Gemini 2.5 Pro/Flash via Google AI Studio (Generative Language API).",
        onde_obter: "https://aistudio.google.com/apikey", prefixo: "AIza",
        passos: ["Acesse aistudio.google.com/apikey", "Clique em \"Create API key\"", "Copie a chave e cole aqui"],
        base_url: "https://generativelanguage.googleapis.com/v1beta/openai", lista_url: "https://generativelanguage.googleapis.com/v1beta/openai/models", lista_formato: "openai",
        capacidades: ["texto", "imagem"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "gemini-2.5-pro", "nome": "Gemini 2.5 Pro", "contexto": 1000000, "entrada": 1.25, "saida": 10, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "gemini-2.5-flash", "nome": "Gemini 2.5 Flash", "contexto": 1000000, "entrada": 0.3, "saida": 2.5, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "gemini-2.5-flash-lite", "nome": "Gemini 2.5 Flash Lite", "contexto": 1000000, "entrada": 0.1, "saida": 0.4, "capacidades": ["texto"], "nivel": "rapido" },
        ],
    },
    deepseek: {
        id: "deepseek", nome: "DeepSeek", formato: "openai",
        descricao: "DeepSeek Chat V3 e R1 — alto desempenho a baixo custo.",
        onde_obter: "https://platform.deepseek.com/api_keys", prefixo: "sk-",
        passos: ["Crie uma conta em platform.deepseek.com", "Acesse API Keys → Create", "Copie a chave (sk-...) e cole aqui"],
        base_url: "https://api.deepseek.com/v1", lista_url: "https://api.deepseek.com/v1/models", lista_formato: "openai",
        capacidades: ["texto"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "deepseek-chat", "nome": "DeepSeek Chat V3", "contexto": 64000, "entrada": 0.27, "saida": 1.1, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "deepseek-reasoner", "nome": "DeepSeek R1", "contexto": 64000, "entrada": 0.55, "saida": 2.19, "capacidades": ["texto"], "nivel": "equilibrado" },
        ],
    },
    kimi: {
        id: "kimi", nome: "Kimi (Moonshot)", formato: "openai",
        descricao: "Moonshot Kimi K-series — contexto longo, OpenAI-compatible.",
        onde_obter: "https://platform.moonshot.cn/console/api-keys", prefixo: "sk-",
        passos: ["Crie uma conta em platform.moonshot.cn", "Acesse Console → API Keys", "Copie a chave e cole aqui"],
        base_url: "https://api.moonshot.ai/v1", lista_url: "https://api.moonshot.ai/v1/models", lista_formato: "openai",
        capacidades: ["texto"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "moonshot-v1-128k", "nome": "Kimi 128K", "contexto": 128000, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "moonshot-v1-32k", "nome": "Kimi 32K", "contexto": 32000, "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "kimi-k2-instruct", "nome": "Kimi K2 Instruct", "contexto": 200000, "capacidades": ["texto"], "nivel": "premium" },
        ],
    },
    qwen: {
        id: "qwen", nome: "Qwen (Alibaba)", formato: "openai",
        descricao: "Qwen 3 / Qwen 2.5 via DashScope (compatibility mode).",
        onde_obter: "https://dashscope.console.aliyun.com/apiKey", prefixo: "sk-",
        passos: ["Crie uma conta em dashscope.aliyun.com", "Acesse API Keys → Create", "Copie a chave e cole aqui"],
        base_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", lista_url: "", lista_formato: "static",
        capacidades: ["texto"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "qwen-max", "nome": "Qwen Max", "contexto": 32000, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "qwen-plus", "nome": "Qwen Plus", "contexto": 131000, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "qwen-turbo", "nome": "Qwen Turbo", "contexto": 1000000, "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "qwen3-235b-a22b", "nome": "Qwen3 235B", "contexto": 128000, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "qwen3-30b-a3b", "nome": "Qwen3 30B", "contexto": 128000, "capacidades": ["texto"], "nivel": "equilibrado" },
        ],
    },
    groq: {
        id: "groq", nome: "Groq", formato: "openai",
        descricao: "Inferência ultra-rápida em LPU — Llama, Mixtral, Gemma, Qwen.",
        onde_obter: "https://console.groq.com/keys", prefixo: "gsk_",
        passos: ["Crie uma conta em console.groq.com", "Acesse API Keys → Create API Key", "Copie a chave (gsk_...) e cole aqui"],
        base_url: "https://api.groq.com/openai/v1", lista_url: "https://api.groq.com/openai/v1/models", lista_formato: "openai",
        capacidades: ["texto", "audio"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "llama-3.3-70b-versatile", "nome": "Llama 3.3 70B Versatile", "contexto": 128000, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "llama-3.1-8b-instant", "nome": "Llama 3.1 8B Instant", "contexto": 128000, "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "mixtral-8x7b-32768", "nome": "Mixtral 8x7B", "contexto": 32768, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "gemma2-9b-it", "nome": "Gemma 2 9B", "contexto": 8192, "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "qwen/qwen3-32b", "nome": "Qwen3 32B", "contexto": 131000, "capacidades": ["texto"], "nivel": "equilibrado" },
        ],
    },
    nvidia: {
        id: "nvidia", nome: "NVIDIA", formato: "openai",
        descricao: "NVIDIA NIM / AI Foundation Models via API OpenAI-compatible.",
        onde_obter: "https://build.nvidia.com/explore/discover", prefixo: "nvapi-",
        passos: ["Acesse build.nvidia.com e entre com sua conta NVIDIA", "Abra um modelo NIM compatível com chat e clique em Get API Key", "Copie a chave (nvapi-...) e cole aqui", "Para NIM self-hosted, informe a URL base do endpoint compatível com /v1", "Planos gratuitos/trial têm cotas por conta; consulte Limits/Billing no console NVIDIA antes de uso em produção"],
        base_url: "https://integrate.api.nvidia.com/v1", lista_url: "https://integrate.api.nvidia.com/v1/models", lista_formato: "openai",
        capacidades: ["texto", "imagem"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        url_editavel: true, url_rotulo: "URL base NVIDIA NIM", url_ajuda: "Use https://integrate.api.nvidia.com/v1 para o serviço NVIDIA ou a URL /v1 do seu NIM self-hosted.",
        modelos: [
            { "id": "nvidia/llama-3.3-nemotron-super-49b-v1", "nome": "Llama 3.3 Nemotron Super 49B", "contexto": 128000, "entrada": 0.1, "saida": 0.4, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "nvidia/llama-3.1-nemotron-70b-instruct", "nome": "Llama 3.1 Nemotron 70B Instruct", "contexto": 128000, "entrada": 1.2, "saida": 1.2, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "meta/llama-3.1-405b-instruct", "nome": "Llama 3.1 405B Instruct", "contexto": 128000, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "meta/llama-3.1-70b-instruct", "nome": "Llama 3.1 70B Instruct", "contexto": 128000, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "mistralai/mixtral-8x7b-instruct-v0.1", "nome": "Mixtral 8x7B Instruct", "contexto": 32768, "capacidades": ["texto"], "nivel": "rapido" },
        ],
    },
    mistral: {
        id: "mistral", nome: "Mistral", formato: "openai",
        descricao: "Mistral Large/Small/Nemo direto da Mistral AI.",
        onde_obter: "https://console.mistral.ai/api-keys", prefixo: "",
        passos: ["Crie uma conta em console.mistral.ai", "Acesse API Keys → Create new key", "Copie a chave e cole aqui"],
        base_url: "https://api.mistral.ai/v1", lista_url: "https://api.mistral.ai/v1/models", lista_formato: "openai",
        capacidades: ["texto"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "mistral-large-latest", "nome": "Mistral Large", "contexto": 128000, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "mistral-small-latest", "nome": "Mistral Small", "contexto": 128000, "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "open-mistral-nemo", "nome": "Mistral Nemo", "contexto": 128000, "capacidades": ["texto"], "nivel": "rapido" },
        ],
    },
    xai: {
        id: "xai", nome: "xAI", formato: "openai",
        descricao: "Grok 3/4 direto da xAI.",
        onde_obter: "https://console.x.ai", prefixo: "xai-",
        passos: ["Crie uma conta em console.x.ai", "Acesse API Keys → Create", "Copie a chave (xai-...) e cole aqui"],
        base_url: "https://api.x.ai/v1", lista_url: "https://api.x.ai/v1/models", lista_formato: "openai",
        capacidades: ["texto", "imagem"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "grok-4", "nome": "Grok 4", "contexto": 256000, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "grok-3", "nome": "Grok 3", "contexto": 131000, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "grok-3-mini", "nome": "Grok 3 Mini", "contexto": 131000, "capacidades": ["texto"], "nivel": "rapido" },
        ],
    },
    cohere: {
        id: "cohere", nome: "Cohere", formato: "openai",
        descricao: "Command R+, Command A — RAG e síntese.",
        onde_obter: "https://dashboard.cohere.com/api-keys", prefixo: "",
        passos: ["Crie uma conta em dashboard.cohere.com", "Acesse API Keys → Create", "Copie a chave e cole aqui"],
        base_url: "https://api.cohere.ai/compatibility/v1", lista_url: "", lista_formato: "static",
        capacidades: ["texto"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "command-a-03-2025", "nome": "Command A", "contexto": 256000, "capacidades": ["texto"], "nivel": "premium" },
            { "id": "command-r-plus-08-2024", "nome": "Command R+", "contexto": 128000, "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "command-r-08-2024", "nome": "Command R", "contexto": 128000, "capacidades": ["texto"], "nivel": "rapido" },
        ],
    },
    together: {
        id: "together", nome: "Together AI", formato: "openai",
        descricao: "Hospedagem aberta de Llama, Qwen, DeepSeek, Mixtral.",
        onde_obter: "https://api.together.xyz/settings/api-keys", prefixo: "",
        passos: ["Crie uma conta em together.ai", "Acesse API Keys → Create", "Copie a chave e cole aqui"],
        base_url: "https://api.together.xyz/v1", lista_url: "https://api.together.xyz/v1/models", lista_formato: "openai",
        capacidades: ["texto", "imagem"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "meta-llama/Llama-3.3-70B-Instruct-Turbo", "nome": "Llama 3.3 70B Turbo", "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "Qwen/Qwen2.5-72B-Instruct-Turbo", "nome": "Qwen 2.5 72B Turbo", "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "deepseek-ai/DeepSeek-V3", "nome": "DeepSeek V3", "capacidades": ["texto"], "nivel": "equilibrado" },
        ],
    },
    fireworks: {
        id: "fireworks", nome: "Fireworks AI", formato: "openai",
        descricao: "Modelos open-source servidos rapidamente.",
        onde_obter: "https://fireworks.ai/account/api-keys", prefixo: "fw_",
        passos: ["Crie uma conta em fireworks.ai", "Acesse API Keys → Create", "Copie a chave (fw_...) e cole aqui"],
        base_url: "https://api.fireworks.ai/inference/v1", lista_url: "https://api.fireworks.ai/inference/v1/models", lista_formato: "openai",
        capacidades: ["texto", "imagem"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "accounts/fireworks/models/llama-v3p3-70b-instruct", "nome": "Llama 3.3 70B", "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "accounts/fireworks/models/deepseek-v3", "nome": "DeepSeek V3", "capacidades": ["texto"], "nivel": "equilibrado" },
        ],
    },
    perplexity: {
        id: "perplexity", nome: "Perplexity", formato: "openai",
        descricao: "Sonar com pesquisa web em tempo real.",
        onde_obter: "https://www.perplexity.ai/settings/api", prefixo: "pplx-",
        passos: ["Crie uma conta em perplexity.ai", "Acesse Settings → API", "Copie a chave (pplx-...) e cole aqui"],
        base_url: "https://api.perplexity.ai", lista_url: "", lista_formato: "static",
        capacidades: ["texto"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "sonar-pro", "nome": "Sonar Pro", "capacidades": ["texto"], "nivel": "premium" },
            { "id": "sonar", "nome": "Sonar", "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "sonar-reasoning-pro", "nome": "Sonar Reasoning Pro", "capacidades": ["texto"], "nivel": "premium" },
        ],
    },
    ollama: {
        id: "ollama", nome: "Ollama", formato: "ollama",
        descricao: "Modelos abertos num servidor Ollama do próprio órgão, publicado na internet.",
        onde_obter: "https://ollama.com/download", prefixo: "",
        passos: ["Instale o Ollama num servidor (ollama.com/download)", "Publique o servidor num endereço https alcançável pela internet", "Cole o endereço terminando em /v1"],
        base_url: "", lista_url: "", lista_formato: "ollama",
        capacidades: ["texto"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        url_editavel: true, url_rotulo: "URL do servidor Ollama", url_ajuda: "Endereço público (https) do servidor Ollama, terminando em /v1. O Ollama no seu computador não é alcançado pelo servidor do SIGO.",
        chave_opcional: true,
        modelos: [
            { "id": "llama3.2", "nome": "Llama 3.2", "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "qwen2.5:14b", "nome": "Qwen 2.5 14B", "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "mistral", "nome": "Mistral", "capacidades": ["texto"], "nivel": "rapido" },
        ],
    },
    elevenlabs: {
        id: "elevenlabs", nome: "ElevenLabs", formato: "voz",
        descricao: "TTS multilíngue — vozes naturais para áudio e vídeo.",
        onde_obter: "https://elevenlabs.io/app/settings/api-keys", prefixo: "",
        passos: ["Crie uma conta em elevenlabs.io", "Acesse Settings → API Keys", "Copie a chave e cole aqui"],
        base_url: "https://api.elevenlabs.io/v1", lista_url: "https://api.elevenlabs.io/v1/models", lista_formato: "static",
        capacidades: ["audio"],
        auth_cabecalho: "xi-api-key", auth_prefixo: "",
        modelos: [
            { "id": "eleven_multilingual_v2", "nome": "Eleven Multilingual v2", "capacidades": ["audio"], "nivel": "premium" },
            { "id": "eleven_turbo_v2_5", "nome": "Eleven Turbo v2.5", "capacidades": ["audio"], "nivel": "rapido" },
            { "id": "eleven_flash_v2_5", "nome": "Eleven Flash v2.5", "capacidades": ["audio"], "nivel": "rapido" },
        ],
    },
    fal: {
        id: "fal", nome: "fal.ai (Vídeo)", formato: "video",
        descricao: "Geração de vídeo por IA — Veo, Kling, Wan, Hailuo e LTX. Cobrança por clipe, na conta do provedor.",
        onde_obter: "https://fal.ai/dashboard/keys", prefixo: "",
        passos: ["Crie uma conta em fal.ai e adicione créditos (a geração de vídeo é cobrada por clipe)", "Acesse fal.ai/dashboard/keys e clique em \"Add key\"", "Copie a chave gerada e cole aqui"],
        base_url: "https://queue.fal.run", lista_url: "", lista_formato: "static",
        capacidades: ["video"],
        auth_cabecalho: "Authorization", auth_prefixo: "Key ",
        modelos: [
            { "id": "fal-ai/veo3", "nome": "Google Veo 3", "capacidades": ["video"], "nivel": "premium" },
            { "id": "fal-ai/veo3/fast", "nome": "Google Veo 3 Fast", "capacidades": ["video"], "nivel": "equilibrado" },
            { "id": "fal-ai/kling-video/v2.5-turbo/pro/text-to-video", "nome": "Kling 2.5 Turbo Pro", "capacidades": ["video"], "nivel": "premium" },
            { "id": "fal-ai/minimax/hailuo-02/standard/text-to-video", "nome": "MiniMax Hailuo 02", "capacidades": ["video"], "nivel": "equilibrado" },
            { "id": "fal-ai/wan/v2.2-a14b/text-to-video", "nome": "Wan 2.2 A14B", "capacidades": ["video"], "nivel": "equilibrado" },
            { "id": "fal-ai/ltx-video-13b-distilled", "nome": "LTX Video 13B", "capacidades": ["video"], "nivel": "rapido" },
        ],
    },
    maritaca: {
        id: "maritaca", nome: "Maritaca AI", formato: "openai",
        descricao: "Modelos Sabiá, treinados para o português do Brasil. Os modelos terminados em -br-sp têm inferência declarada no Brasil (São Paulo).",
        onde_obter: "https://plataforma.maritaca.ai", prefixo: "",
        passos: ["Crie uma conta em plataforma.maritaca.ai", "Gere uma chave de API", "Copie a chave e cole aqui"],
        base_url: "https://chat.maritaca.ai/api", lista_url: "", lista_formato: "static",
        capacidades: ["texto"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        modelos: [
            { "id": "sabia-4-br-sp", "nome": "Sabiá 4 (Brasil)", "entrada": 6.5, "saida": 26, "moeda": "BRL", "pais": "BR", "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "sabiazinho-4-br-sp", "nome": "Sabiazinho 4 (Brasil)", "entrada": 1.3, "saida": 5.2, "moeda": "BRL", "pais": "BR", "capacidades": ["texto"], "nivel": "rapido" },
            { "id": "sabia-4-thinking-br-sp", "nome": "Sabiá 4 Thinking (Brasil)", "entrada": 6.5, "saida": 52, "moeda": "BRL", "pais": "BR", "capacidades": ["texto"], "nivel": "premium" },
            { "id": "sabia-4", "nome": "Sabiá 4", "entrada": 5, "saida": 20, "moeda": "BRL", "capacidades": ["texto"], "nivel": "equilibrado" },
            { "id": "sabiazinho-4", "nome": "Sabiazinho 4", "entrada": 1, "saida": 4, "moeda": "BRL", "capacidades": ["texto"], "nivel": "rapido" },
        ],
    },
    personalizado: {
        id: "personalizado", nome: "Personalizado", formato: "openai",
        descricao: "Qualquer servidor compatível com a API da OpenAI, com endereço próprio (por exemplo, um servidor do próprio órgão).",
        onde_obter: "", prefixo: "",
        passos: ["Peça à equipe de tecnologia o endereço do servidor (terminando em /v1) e, se houver, a chave", "Cole o endereço e a chave aqui", "Cadastre à mão os modelos que o servidor oferece"],
        base_url: "", lista_url: "", lista_formato: "openai",
        capacidades: ["texto"],
        auth_cabecalho: "Authorization", auth_prefixo: "Bearer ",
        url_editavel: true, url_rotulo: "Endereço do servidor", url_ajuda: "Endereço público (https) compatível com a API da OpenAI, terminando em /v1.",
        chave_opcional: true,
        modelos: [],
    },
};
exports.ORDEM_PROVEDORES = Object.keys(exports.PROVEDORES);
const SEDE = 'país da sede; o provedor pode tratar dados em outros países';
exports.TRATAMENTO = {
    openrouter: { pais: '', nota: 'roteia para vários provedores; o país depende do modelo escolhido', politica: 'https://openrouter.ai/privacy' },
    anthropic: { pais: 'US', nota: SEDE, politica: 'https://www.anthropic.com/legal/privacy' },
    openai: { pais: 'US', nota: SEDE, politica: 'https://openai.com/policies/row-privacy-policy/' },
    google: { pais: 'US', nota: SEDE, politica: 'https://ai.google.dev/gemini-api/terms' },
    deepseek: { pais: 'CN', nota: 'a política declara armazenamento na China', politica: 'https://platform.deepseek.com/downloads/DeepSeek%20Privacy%20Policy.html' },
    kimi: { pais: 'CN', nota: SEDE, politica: 'https://platform.moonshot.ai/docs/agreement/userprivacy' },
    qwen: { pais: 'SG', nota: 'endereço internacional (Singapura) da Alibaba Cloud', politica: 'https://www.alibabacloud.com/help/en/legal/latest/alibaba-cloud-international-website-privacy-policy' },
    groq: { pais: 'US', nota: SEDE, politica: 'https://groq.com/privacy-policy/' },
    nvidia: { pais: 'US', nota: SEDE, politica: 'https://www.nvidia.com/en-us/about-nvidia/privacy-policy/' },
    mistral: { pais: 'FR', nota: 'a política declara tratamento na União Europeia', politica: 'https://mistral.ai/terms/' },
    xai: { pais: 'US', nota: SEDE, politica: 'https://x.ai/legal/privacy-policy' },
    cohere: { pais: 'CA', nota: SEDE, politica: 'https://cohere.com/privacy' },
    together: { pais: 'US', nota: SEDE, politica: 'https://www.together.ai/privacy' },
    fireworks: { pais: 'US', nota: SEDE, politica: 'https://fireworks.ai/privacy-policy' },
    perplexity: { pais: 'US', nota: SEDE, politica: 'https://www.perplexity.ai/hub/legal/privacy-policy' },
    ollama: { pais: '', nota: 'servidor do próprio órgão: o órgão declara se fica no Brasil', politica: '' },
    elevenlabs: { pais: 'US', nota: SEDE, politica: 'https://elevenlabs.io/privacy-policy' },
    fal: { pais: 'US', nota: SEDE, politica: 'https://fal.ai/privacy' },
    maritaca: { pais: 'BR', nota: 'empresa brasileira; só os modelos -br-sp têm inferência declarada no Brasil', politica: 'https://www.maritaca.ai/en/blog/inferencia-no-brasil/' },
    personalizado: { pais: '', nota: 'servidor indicado pelo órgão: o órgão declara se fica no Brasil', politica: '' },
};
exports.NOME_PAIS = { BR: 'Brasil', US: 'Estados Unidos', CN: 'China', SG: 'Singapura', FR: 'França (UE)', CA: 'Canadá' };
/** Provedores cujo servidor é escolhido pelo órgão (o órgão declara o país). */
const servidorDoOrgao = (prov) => { var _a; return !!((_a = exports.PROVEDORES[prov]) === null || _a === void 0 ? void 0 : _a.url_editavel); };
exports.servidorDoOrgao = servidorDoOrgao;
/**
 * B3: o modelo trata os dados no Brasil? Só com declaração: do modelo (`pais: 'BR'`) ou, no servidor do órgão, a
 * declaração `no_brasil` salva com a chave. Provedor brasileiro sem modelo -br-sp não conta.
 */
function noBrasil(prov, modelo, noBrasilDeclarado) {
    if ((0, exports.servidorDoOrgao)(prov))
        return noBrasilDeclarado === true;
    return (modelo === null || modelo === void 0 ? void 0 : modelo.pais) === 'BR';
}
exports.RESIDENCIAS = ['livre', 'sensivel', 'tudo'];
exports.NOME_RESIDENCIA = {
    livre: 'Sem exigência de país',
    sensivel: 'Documentos restritos e registros com sigilo só com tratamento no Brasil',
    tudo: 'Tudo só com tratamento no Brasil',
};
const residenciaDe = (v) => (exports.RESIDENCIAS.includes(v) ? v : 'livre');
exports.residenciaDe = residenciaDe;
/** Motivo da recusa (ou null) para uma chamada, pela regra do órgão. */
function recusaResidencia(r, sensivel, noBr, nomeModelo) {
    if (noBr || r === 'livre' || (r === 'sensivel' && !sensivel))
        return null;
    return r === 'tudo'
        ? `O órgão exige tratamento no Brasil para todas as chamadas de IA, e ${nomeModelo} não tem tratamento declarado no Brasil.`
        : `Esta tarefa usa documento restrito ou registro com sigilo, e o órgão exige tratamento no Brasil nesses casos: ${nomeModelo} não tem tratamento declarado no Brasil. Configure um modelo com tratamento no Brasil.`;
}
exports.CAPACIDADES = ['texto', 'imagem', 'audio', 'video', 'embedding'];
/** Dono da configuração da plataforma em labConfig/labChaves (id de órgão nunca começa com "_"). */
exports.DONO_PLATAFORMA = '_plataforma';
// ── Chaves ──────────────────────────────────────────────────────────────────
/** Valida a chave colada: sem espaços, tamanho razoável. Devolve a chave limpa. */
function limparChave(v) {
    const s = String(v !== null && v !== void 0 ? v : '').trim();
    if (s.length < 8 || s.length > 500 || /\s/.test(s))
        throw new Invalido('Chave inválida: cole a chave inteira, sem espaços.');
    return s;
}
/** O que a tela mostra da chave: só os 4 últimos caracteres. */
const finalDaChave = (chave) => (chave.length > 4 ? chave.slice(-4) : '');
exports.finalDaChave = finalDaChave;
/** Tira a chave (e pedaços longos dela) de qualquer texto que vá para a tela ou para log. */
function semChave(texto, chave) {
    let t = String(texto || '');
    if (chave && chave.length >= 8)
        t = t.split(chave).join('…');
    return t.replace(/(sk|pk|key|pplx|xai|gsk|nvapi)[-_][A-Za-z0-9_-]{12,}/gi, '…').slice(0, 300);
}
// ── Endereços (proteção contra SSRF) ────────────────────────────────────────
/** IP de rede interna, local ou de metadados: o servidor nunca chama. */
function ipPrivado(ip) {
    const v = ip.toLowerCase().replace(/^\[|\]$/g, '');
    if (v.includes(':')) {
        if (v === '::1' || v === '::')
            return true;
        const m = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
        if (m)
            return ipPrivado(m[1]);
        return /^(fc|fd|fe8|fe9|fea|feb)/.test(v);
    }
    const p = v.split('.').map(Number);
    if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
        return true;
    const [a, b] = p;
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
        || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
/**
 * Endereço informado pelo órgão (Ollama, NVIDIA NIM, Personalizado): https,
 * sem usuário/senha, sem localhost, IP interno ou servidor de metadados.
 * A resolução de nome (DNS) é conferida de novo na hora da chamada.
 */
function validarUrl(v) {
    const s = String(v !== null && v !== void 0 ? v : '').trim().replace(/\/+$/, '');
    let u;
    try {
        u = new URL(s);
    }
    catch (_a) {
        throw new Invalido('Endereço inválido.');
    }
    if (u.protocol !== 'https:')
        throw new Invalido('Use um endereço https.');
    if (u.username || u.password)
        throw new Invalido('Não coloque usuário e senha no endereço.');
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')
        || host === 'metadata' || (/^[\d.]+$/.test(host) && ipPrivado(host)) || (host.includes(':') && ipPrivado(host))) {
        throw new Invalido('Endereço interno não é permitido: o servidor do SIGO só chama endereços públicos.');
    }
    if (s.length > 300)
        throw new Invalido('Endereço longo demais.');
    return s;
}
// ── Catálogo ────────────────────────────────────────────────────────────────
const num = (v, max) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined;
};
/** Modelo recebido da tela: id e nome limpos, números não negativos, capacidades conhecidas. */
function limparModelo(m) {
    var _a, _b;
    const id = String((_a = m === null || m === void 0 ? void 0 : m.id) !== null && _a !== void 0 ? _a : '').trim();
    if (!id || id.length > 200 || /[\u0000-\u001f]/.test(id))
        throw new Invalido('Modelo sem identificação válida.');
    const caps = Array.isArray(m.capacidades) ? m.capacidades.filter((c) => exports.CAPACIDADES.includes(c)) : [];
    const out = {
        id,
        nome: String((_b = m.nome) !== null && _b !== void 0 ? _b : id).trim().slice(0, 120) || id,
        capacidades: caps.length ? [...new Set(caps)] : ['texto'],
    };
    const contexto = num(m.contexto, 100000000);
    if (contexto !== undefined)
        out.contexto = Math.round(contexto);
    const entrada = num(m.entrada, 10000);
    if (entrada !== undefined)
        out.entrada = entrada;
    const saida = num(m.saida, 10000);
    if (saida !== undefined)
        out.saida = saida;
    const cl = num(m.cache_leitura, 10000);
    if (cl !== undefined)
        out.cache_leitura = cl;
    const ce = num(m.cache_escrita, 10000);
    if (ce !== undefined)
        out.cache_escrita = ce;
    if (m.nivel === 'rapido' || m.nivel === 'equilibrado' || m.nivel === 'premium')
        out.nivel = m.nivel;
    // B3: preço em reais vale como veio; o país (`pais`) não vem da tela: só do cadastro (paisDoCadastro).
    if (m.moeda === 'BRL')
        out.moeda = 'BRL';
    const rec = Array.isArray(m.recursos) ? exports.RECURSOS.filter((r) => m.recursos.includes(r)) : [];
    if (rec.length)
        out.recursos = rec;
    const notas = (0, labNotasModelos_1.notasLimpas)(m.notas);
    if (notas)
        out.notas = notas;
    return out;
}
const capsDoNome = (id) => (/embed/i.test(id) ? ['embedding'] : ['texto']);
/**
 * Converte a resposta de "buscar modelos" de cada provedor para o formato
 * comum, completando preço e contexto com os modelos iniciais do cadastro.
 */
function normalizarModelos(prov, json) {
    const fixos = new Map(prov.modelos.map((m) => [m.id, m]));
    let lista = [];
    if (prov.lista_formato === 'ollama') {
        lista = ((json === null || json === void 0 ? void 0 : json.models) || []).map((m) => ({ id: String(m.name || m.model || ''), nome: String(m.name || m.model || ''), capacidades: capsDoNome(String(m.name || '')) }));
    }
    else if (prov.lista_formato === 'openrouter') {
        lista = ((json === null || json === void 0 ? void 0 : json.data) || []).map((m) => {
            var _a, _b, _c, _d, _e;
            const ent = Number((_a = m.pricing) === null || _a === void 0 ? void 0 : _a.prompt) * 1e6;
            const sai = Number((_b = m.pricing) === null || _b === void 0 ? void 0 : _b.completion) * 1e6;
            const cl = Number((_c = m.pricing) === null || _c === void 0 ? void 0 : _c.input_cache_read) * 1e6;
            const ce = Number((_d = m.pricing) === null || _d === void 0 ? void 0 : _d.input_cache_write) * 1e6;
            const mods = ((_e = m.architecture) === null || _e === void 0 ? void 0 : _e.input_modalities) || [];
            const caps = ['texto'];
            if (mods.includes('image'))
                caps.push('imagem');
            if (mods.includes('audio'))
                caps.push('audio');
            const params = Array.isArray(m.supported_parameters) ? m.supported_parameters : [];
            const recursos = [];
            if (params.includes('tools'))
                recursos.push('ferramentas');
            if (params.includes('reasoning') || params.includes('include_reasoning'))
                recursos.push('raciocinio');
            if (params.includes('structured_outputs') || params.includes('response_format'))
                recursos.push('json');
            return Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign({ id: String(m.id || ''), nome: String(m.name || m.id || '') }, (m.context_length ? { contexto: Number(m.context_length) } : {})), (Number.isFinite(ent) ? { entrada: +ent.toFixed(4) } : {})), (Number.isFinite(sai) ? { saida: +sai.toFixed(4) } : {})), (Number.isFinite(cl) && cl > 0 ? { cache_leitura: +cl.toFixed(4) } : {})), (Number.isFinite(ce) && ce > 0 ? { cache_escrita: +ce.toFixed(4) } : {})), { capacidades: caps }), (recursos.length ? { recursos } : {}));
        });
    }
    else if (prov.lista_formato === 'anthropic') {
        lista = ((json === null || json === void 0 ? void 0 : json.data) || []).map((m) => ({ id: String(m.id || ''), nome: String(m.display_name || m.id || ''), capacidades: ['texto', 'imagem'] }));
    }
    else if (prov.lista_formato === 'openai') {
        lista = ((json === null || json === void 0 ? void 0 : json.data) || []).map((m) => {
            const id = String(m.id || '').replace(/^models\//, '');
            return { id, nome: id, capacidades: capsDoNome(id) };
        });
    }
    else {
        lista = [...prov.modelos];
    }
    return lista.filter((m) => m.id).map((m) => {
        var _a, _b, _c;
        const f = fixos.get(m.id);
        return f ? Object.assign(Object.assign(Object.assign({}, f), m), { nome: f.nome || m.nome, capacidades: f.capacidades, entrada: (_a = m.entrada) !== null && _a !== void 0 ? _a : f.entrada, saida: (_b = m.saida) !== null && _b !== void 0 ? _b : f.saida, contexto: (_c = m.contexto) !== null && _c !== void 0 ? _c : f.contexto }) : m;
    }).sort((a, b) => a.id.localeCompare(b.id));
}
/** Ordem de uso (D1): chave do órgão; senão a da plataforma, se autorizada para o provedor; senão nada. */
function resolverFonte(a) {
    var _a, _b;
    if (a.orgTemChave)
        return 'orgao';
    if (a.plataformaTemChave && ((_b = (_a = a.autorizacao) === null || _a === void 0 ? void 0 : _a.provedores) === null || _b === void 0 ? void 0 : _b.includes(a.provedor)) && a.autorizacao.orcamento_brl > 0)
        return 'plataforma';
    return null;
}
// ── Custo e orçamento ───────────────────────────────────────────────────────
/**
 * A1: fração do preço de entrada cobrada pelo cache quando o catálogo não diz. Anthropic: leitura a 10% e gravação
 * a 125%. Nos outros, a leitura vai a 50% (o menor desconto publicado; o real pode ser maior) e não há gravação paga.
 * ponytail: padrão por formato; quem souber o preço exato do modelo põe no catálogo.
 */
const fatoresCache = (formato) => (formato === 'anthropic' ? { leitura: 0.1, escrita: 1.25 } : { leitura: 0.5, escrita: 1 });
exports.fatoresCache = fatoresCache;
/** Custo em US$ de uma chamada pelo preço do catálogo (US$ por milhão de tokens). */
const custoUsd = (m, tokensEntrada, tokensSaida, cache = {}) => {
    var _a, _b;
    const f = (0, exports.fatoresCache)(cache.formato || '');
    const e = m.entrada || 0;
    const leitura = (_a = m.cache_leitura) !== null && _a !== void 0 ? _a : e * f.leitura;
    const escrita = (_b = m.cache_escrita) !== null && _b !== void 0 ? _b : e * f.escrita;
    return (e * tokensEntrada + (m.saida || 0) * tokensSaida + leitura * (cache.leitura || 0) + escrita * (cache.escrita || 0)) / 1e6;
};
exports.custoUsd = custoUsd;
/** B3: custo em R$ (preço do catálogo em US$ vezes a cotação, ou já em reais quando `moeda` é BRL). */
const custoBrl = (m, tokensEntrada, tokensSaida, cotacao, cache = {}) => (0, exports.custoUsd)(m, tokensEntrada, tokensSaida, cache) * (m.moeda === 'BRL' ? 1 : cotacao);
exports.custoBrl = custoBrl;
/** B3: o modelo do cadastro (com `pais`), se existir; o catálogo do órgão não declara país. */
/**
 * 6.63: variante "só em lote" de um modelo (id terminado em ":batch", como nos agregadores): o provedor recusa a
 * chamada direta (404). Na chamada direta o SIGO usa o mesmo modelo sem o sufixo.
 */
const soLote = (id) => /:batch$/i.test(String(id || ''));
exports.soLote = soLote;
const idDireto = (id) => String(id || '').replace(/:batch$/i, '');
exports.idDireto = idDireto;
const modeloDoCadastro = (prov, id) => { var _a; return (_a = exports.PROVEDORES[prov]) === null || _a === void 0 ? void 0 : _a.modelos.find((m) => m.id === id); };
exports.modeloDoCadastro = modeloDoCadastro;
const partesSP = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d).map((p) => [p.type, p.value]));
/** Mês de referência do orçamento, no horário de Brasília: "2026-12". */
const mesDe = (d) => { const p = partesSP(d); return `${p.year}-${p.month}`; };
exports.mesDe = mesDe;
/** Dia do mês no horário de Brasília: "02". */
const diaDe = (d) => partesSP(d).day;
exports.diaDe = diaDe;
/** Orçamento enviado pela tela. O mensal é obrigatório (D1); os por pessoa, 0 = sem limite. */
function limparOrcamento(o) {
    const mensal = num(o === null || o === void 0 ? void 0 : o.mensal_brl, 10000000);
    if (!mensal)
        throw new Invalido('Defina o orçamento mensal em reais (maior que zero).');
    const pm = num(o.pessoa_mes_brl, 10000000) || 0;
    const pd = num(o.pessoa_dia_brl, 10000000) || 0;
    if (pm > mensal)
        throw new Invalido('O limite por pessoa no mês não pode passar do orçamento do órgão.');
    if (pd && pm && pd > pm)
        throw new Invalido('O limite por pessoa no dia não pode passar do limite no mês.');
    return { mensal_brl: +mensal.toFixed(2), pessoa_mes_brl: +pm.toFixed(2), pessoa_dia_brl: +pd.toFixed(2) };
}
/**
 * Pode chamar a IA agora? Devolve o motivo da recusa ou null.
 * Sem orçamento não há chamada (D1). Os limites por pessoa valem para as duas fontes.
 */
function motivoSemOrcamento(a) {
    var _a, _b, _c;
    const orc = a.orcamento || {};
    if (a.fonte === 'orgao') {
        if (!(Number(orc.mensal_brl) > 0))
            return 'O órgão ainda não definiu o orçamento do Laboratório. Sem orçamento, a IA não é usada.';
        if ((a.uso.orgao_brl || 0) >= Number(orc.mensal_brl))
            return 'O orçamento do órgão para este mês acabou. O acervo continua disponível sem IA.';
    }
    else {
        const lim = Number((_a = a.autorizacao) === null || _a === void 0 ? void 0 : _a.orcamento_brl) || 0;
        if (!(lim > 0))
            return 'A plataforma não definiu orçamento para este órgão.';
        if ((a.uso.plataforma_brl || 0) >= lim)
            return 'O orçamento que a plataforma deu ao órgão para este mês acabou.';
    }
    const p = ((_b = a.uso.pessoas) === null || _b === void 0 ? void 0 : _b[a.uid]) || {};
    const limMes = a.limitePessoa ? a.limitePessoa.mes_brl : Number(orc.pessoa_mes_brl);
    const limDia = a.limitePessoa ? a.limitePessoa.dia_brl : Number(orc.pessoa_dia_brl);
    const peca = 'Para aumentar, peça a quem administra o órgão (Painel › Assistente › Quem usa e limites).';
    if (limMes > 0 && (p.mes_brl || 0) >= limMes)
        return `Seu limite de gasto com IA neste mês acabou. ${peca}`;
    if (limDia > 0 && (((_c = p.dias) === null || _c === void 0 ? void 0 : _c[a.dia]) || 0) >= limDia)
        return `Seu limite de gasto com IA de hoje acabou. Amanhã ele volta. ${peca}`;
    return null;
}
/** Avisos de orçamento (50%, 80%, 100%) que a chamada fez cruzar e ainda não foram dados. */
function avisosCruzados(antes, depois, limite, jaDados = []) {
    if (!(limite > 0))
        return [];
    return [50, 80, 100].filter((n) => !jaDados.includes(n) && antes < limite * n / 100 && depois >= limite * n / 100);
}
//# sourceMappingURL=labProvedores.js.map