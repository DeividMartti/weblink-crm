# Publicação no GitHub Pages

O CRM é uma aplicação estática: depois de publicado no GitHub Pages, não é necessário iniciar `python -m http.server` nem clicar em Play no VS Code.

## Primeiro acesso

1. Abra a URL do GitHub Pages.
2. Informe a chave publicável do Supabase uma única vez naquele navegador e clique em **Salvar e continuar**.
3. Entre com a conta proprietária do CRM.

A chave fica salva no armazenamento do navegador para aquela URL. Não use `service_role` nem `sb_secret`.

## Atualizações

Edite os arquivos, faça commit e push para `main`. O GitHub Pages publica a versão atualizada automaticamente.

## Servidor local opcional

Para testar antes do push:

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

