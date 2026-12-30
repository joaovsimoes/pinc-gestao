# Formulários PINC

O projeto Firebase é pinc-gestao. O domínio www.gestaopinc.com.br deve apontar ao Hosting desse projeto. Publicar Hosting e Functions juntos. A função requer faturamento habilitado e acesso a Firestore. Antes de liberar, conferir que as regras implantadas negam leitura e escrita por clientes nas coleções pincForms, formManagers e formCounters e respectivas subcoleções. As regras do repositório já negam por padrão. Não substituir regras de produção sem comparar.

No ambiente administrativo com Node 22, Firebase CLI e credenciais de administrador do projeto, executar da raiz:

```sh
npm --prefix functions install
node --test functions/forms.test.js
firebase deploy --only functions:pincForms,hosting --project pinc-gestao
```

A tela dedicada informa o ID da conta de Gestão. Confirme o ID e o perfil em fonte administrativa confiável antes de autorizar. Não conceda acesso com base apenas no ID informado pelo solicitante. A senha de formulários é independente. Não use a senha do portal. Em Bash, para habilitar ou trocar a senha, use o nível 5 para Master ou 4 para Hub.

```bash
read -rp 'ID confirmado da Gestão: ' manager
read -rp 'Nível confirmado (4 ou 5): ' level
read -rsp 'Nova senha de formulários (mínimo 12 caracteres): ' pass
printf '%s' "$pass" | node functions/manager.js "$manager" "$level"
unset pass
```

Ao desativar ou rebaixar a conta na Gestão, revogue também a autorização no serviço de formulários. A remoção e a troca de senha invalidam as sessões anteriores.

```bash
node functions/manager.js "$manager" off
```

Teste com dados fictícios nas duas rotas, em outro aparelho, antes de coletar CPFs. Confira o download e a leitura dos PNGs e a exportação de planilhas. A pesquisa registra somente respostas e código no documento. Evite perguntas identificáveis. Os logs técnicos da infraestrutura podem conter metadados de conexão. Defina os prazos de retenção dos dados, relatórios e logs com o administrador responsável.
