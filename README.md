# CRM Weblink Studio — armazenamento e migração

## Estado em 06/12/2026

- A aplicação usa `localStorage` (`weblink-crm-v1`) como cache e cópia local de recuperação. A autenticação e a sincronização Supabase estão implementadas em `supabase-sync.js`.
- O backup manual inicial em `backup-json/weblink-crm-backup-2026-12-06.json` contém 8 leads com IDs únicos e 8 atividades. A cópia mais recente do CRM local, `backup-json/weblink-crm-live-before-supabase-2026-12-06.json`, contém os 8 leads enriquecidos e 9 atividades; tarefas e mensagens estão vazias.
- Uma cópia de segurança foi preservada como `backup-json/weblink-crm-pre-supabase-2026-12-06.json`.
- O projeto Supabase está no plano gratuito. O schema seguro foi aplicado e verificado: 8 tabelas `crm_*`, RLS ativada nas 8 e 23 políticas. O workspace `9fcfb191-a321-4263-b7cb-77c96001d8c3` foi criado.
- A conta proprietária já existe no Supabase Auth e foi vinculada ao workspace como `owner`. A importação foi executada e conferida: 8 leads e 9 atividades. O script `backup-json/supabase-import-current-crm-2026-12-06.sql` permanece como registro e interrompe se o workspace já tiver leads ou atividades.

## Próximos passos para concluir

1. Na pasta `projeto/`, iniciar `python -m http.server 8765 --bind 127.0.0.1`, abrir `http://127.0.0.1:8765/`, informar a chave publicável salva no Vault do OpenBot e entrar com a conta proprietária. A chave fica no `localStorage` desse navegador; nunca usar `service_role` ou `sb_secret`.
2. Após o primeiro login, conferir no app a leitura e a gravação autenticadas; esse teste depende da senha ser digitada diretamente na tela do CRM.
3. Depois, avaliar hospedagem HTTPS, bucket privado para anexos, API segura para integrações dos agentes e relatórios/calendário. Não publicar credenciais de serviço no navegador.

## Segurança

As políticas dão acesso apenas a usuários autenticados associados ao workspace; edição exige papel `owner`, `admin` ou `editor`. Não existe política para `anon`. A administração de membros deve ser feita manualmente no servidor/Dashboard, sem fluxo de autoinscrição no cliente.

A chave publicável não está embutida no código. A tela inicial solicita essa chave e a guarda somente no `localStorage` do navegador; a senha do usuário é enviada apenas ao Supabase Auth. O cliente usa políticas RLS; não há fluxo de cadastro automático nem uso de `service_role`.

O schema de referência está em `supabase-schema.secure.sql`. O antigo `supabase-schema.sql` não é o que foi aplicado.



## Reformulação visual do CRM — 06/12/2026

- Preservados os 8 registros e os backups existentes.
- Reformuladas as telas de visão geral, leads, Kanban, nichos, campos personalizados, configurações, banco de dados e backup, mantendo os fluxos existentes.
- Os ícones são SVGs locais; a interface não depende de uma fonte de ícones remota.
- O dashboard resume os dados existentes e mostra evolução apenas quando há datas registradas; não inventa histórico ou tendências.
- O Kanban mantém a mudança de etapa sincronizada com a tabela e salva no `localStorage`. Não dispara tarefas para agentes externos.
- A tabela exibe campos personalizados existentes, com edição rápida; a tela Campos personalizados continua usando a administração atual de campos.
- A aplicação mantém cache local e sincroniza leads, atividades, campos personalizados, visualizações e preferências após autenticação no Supabase. A autenticação exige a chave publicável e a conta já vinculada ao workspace.

Pendências: validar login, leitura e gravação no navegador com a conta proprietária; galeria, calendário e relatórios avançados; colunas configuráveis na tabela; edição inline completa; persistência da ordem dos leads na mesma coluna; gráficos interativos e painel de detalhes. O schema não foi alterado na integração do frontend.
