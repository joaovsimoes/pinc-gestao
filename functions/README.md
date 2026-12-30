# Formulários PINC

O projeto Firebase é pinc-gestao. O domínio www.gestaopinc.com.br deve apontar ao Hosting desse projeto. Publicar Hosting e Functions juntos. A função requer faturamento habilitado e acesso a Firestore. Antes de liberar, conferir que as regras implantadas negam leitura e escrita por clientes nas coleções pincForms, formManagers e formCounters e respectivas subcoleções. As regras do repositório já negam por padrão. Não substituir regras de produção sem comparar.

No ambiente administrativo com Node 22, Firebase CLI e credenciais de administrador do projeto, executar da raiz:

```sh
npm --prefix functions install
node --test functions/forms.test.js
firebase deploy --only functions:pincForms,hosting --project pinc-gestao
```

Os gestores usam o login normal do PINC. O serviço valida a identidade e o perfil a cada solicitação. Como a coleção antiga de acessos aceita gravações de clientes, confirme com o responsável, por fonte confiável, o ID, nome de usuário e nível (4 ou 5) antes de vincular cada conta. Com as credenciais administrativas, execute na raiz do projeto:

    node functions/manager.js ID USUARIO NIVEL

Não forneça nenhuma senha ao script. Repita após uma redefinição de senha ou mudança de perfil. Para revogar imediatamente, execute:

    node functions/manager.js ID off

Teste com dados fictícios nas duas rotas, em outro aparelho, antes de coletar CPFs. Confira o download e a leitura dos PNGs e a exportação de planilhas. A pesquisa registra somente respostas e código no documento. Evite perguntas identificáveis. Os logs técnicos da infraestrutura podem conter metadados de conexão. Defina os prazos de retenção dos dados, relatórios e logs com o administrador responsável.
