# Ingestão segura de leads do Bruno

Esta Edge Function grava leads e uma atividade em `crm_leads` e `crm_activities`, as tabelas que o CRM já sincroniza. Ela usa `service_role` somente no ambiente server side do Supabase; nunca inclua essa chave no GitHub, no navegador, no prompt do agente ou no payload. O agente envia `sourceId`, `lead` e, opcionalmente, `activity` por HTTPS usando o segredo `BRUNO_INGEST_TOKEN` no cabeçalho `x-bruno-token`.

## Configuração necessária

1. No projeto Supabase cujo URL é o usado pelo `supabase-sync.js`, implante esta função com verificação JWT da plataforma desabilitada para permitir autenticação pelo token dedicado. A função valida esse token antes de ler qualquer corpo para escrita.
2. Configure no ambiente da função `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CRM_WORKSPACE_ID` e `BRUNO_INGEST_TOKEN`. Gere um token longo e aleatório e guarde-o em um cofre de segredos; não o registre no repositório.
3. Configure a URL da função e `BRUNO_INGEST_TOKEN` no conector de ação/API do Bruno, que deve enviar JSON `{ "sourceId": "id-estavel-da-fonte", "lead": { "name": "...", "niche": "..." }, "activity": "..." }` via POST.
4. Teste primeiro com um lead de teste aprovado. `sourceId` precisa ser estável por negócio: a chave idempotente `bruno-${sourceId}` atualiza o mesmo lead e atividade em chamadas repetidas.

Resposta de sucesso contém apenas IDs. Erros retornam códigos genéricos sem vazar detalhes do banco. O token deve ser rotacionado se exposto. Limite de origem CORS é irrelevante para chamada server to server e não substitui o token.

## Estado

O código está preparado localmente. Ainda requer implantar a função e cadastrar os quatro segredos no Supabase, além de configurar o conector/API de saída do agente Bruno. Nada foi publicado nem alterado no banco durante esta implementação.
