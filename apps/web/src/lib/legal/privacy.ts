import { LEGAL_PATHS } from '@patudos/shared';
import type { LegalBlock, LegalDocument, LegalList, LegalTable, LegalText } from './types';

/*
 * Privacy policy (pt-PT), written from the data inventory in
 * docs/superpowers/plans/2026-10-30-launch-pack.md §2 — the only source of what is said here.
 * Every claim describes what the code does today (evidence in the inventory); retention the
 * code does not decide is a placeholder or "enquanto a conta existir", never an invented period.
 * When a new kind of personal data appears, update the inventory first, then this file and the
 * Data safety answers in docs/lancamento.md.
 */

const p = (text: LegalText, tone?: 'callout'): LegalBlock =>
  tone ? { type: 'paragraph', text, tone } : { type: 'paragraph', text };
const list = (items: LegalText[], ordered = false): LegalList => ({
  type: 'list',
  ordered,
  items,
});
const DATA_COLUMNS = ['Dados', 'Para quê', 'Fundamento', 'Durante quanto tempo'] as const;
const dataTable = (caption: string, rows: LegalText[][]): LegalTable => ({
  type: 'table',
  caption,
  columns: DATA_COLUMNS,
  rows,
});

const CONTRACT = 'Contrato';
const LEGITIMATE = 'Interesse legítimo';
const WHILE_ACCOUNT = 'Enquanto a conta existir';

const deleteAccountLink = { href: LEGAL_PATHS.deleteAccount, text: 'Apagar a conta' };
const rightsLink = { href: `${LEGAL_PATHS.privacy}#direitos`, text: 'Os teus direitos' };
const retentionLink = { href: `${LEGAL_PATHS.privacy}#conservacao`, text: 'Por quanto tempo' };

export const privacyPolicy: LegalDocument = {
  title: 'Política de privacidade',
  description:
    'Que dados pessoais o Patudos trata, para quê, durante quanto tempo, com quem os partilha e como apagar a conta.',
  intro: [
    'Esta política explica que dados pessoais o Patudos trata quando usas a app Patudos ou o site, para quê, com que fundamento, durante quanto tempo, com quem são partilhados e como exerces os teus direitos ao abrigo do Regulamento Geral sobre a Proteção de Dados (RGPD).',
    'Descrevemos o que a app faz hoje. Quando um prazo ainda não está definido, dizemo-lo.',
  ],
  sections: [
    {
      id: 'quem-somos',
      heading: 'Quem somos',
      blocks: [
        p(
          'O Patudos é uma app para quem tem animais de estimação em Portugal: perfis dos animais, uma rede social, um boletim de saúde e Perdidos & Achados — alertas de desaparecimento, avistamentos, registos de animais encontrados e coleiras com código QR. O site mostra as páginas públicas dos alertas, das coleiras e das organizações verificadas, e estas páginas legais.',
        ),
        p(
          'O responsável pelo tratamento dos dados é [NOME DO RESPONSÁVEL], NIF [NIF DO RESPONSÁVEL], com morada em [MORADA DO RESPONSÁVEL].',
        ),
        p([
          'Para qualquer assunto de privacidade, escreve para ',
          { strong: '[EMAIL DE PRIVACIDADE]' },
          '. Encarregado de proteção de dados: [EPD OU NÃO APLICÁVEL].',
        ]),
        p(
          'Esta política aplica-se a quem tem conta na app, a quem visita o site e a quem usa sem conta os formulários do site "Vi este animal" e "Encontrei este animal".',
        ),
      ],
    },
    {
      id: 'apagar-conta',
      heading: 'Apagar a conta Patudos e os teus dados',
      highlight: true,
      blocks: [
        p(
          [
            { strong: 'Na app Patudos:' },
            ' Perfil → Apagar conta. Confirmas com a tua palavra-passe ou, se entraste com o Google, com a tua conta Google, e a conta é apagada de imediato e de forma definitiva. Se quiseres guardar uma cópia, usa antes Perfil → Exportar os meus dados.',
          ],
          'callout',
        ),
        p(
          [
            { strong: 'Sem acesso à app:' },
            ' envia um email para ',
            { strong: '[EMAIL DE PRIVACIDADE]' },
            ' a partir do endereço de email da tua conta, com o assunto "Apagar conta Patudos". Não precisas de instalar a app. Respondemos no prazo máximo de um mês (artigo 12.º, n.º 3, do RGPD). Se o pedido não vier do email da conta, podemos pedir-te que confirmes que és o titular.',
          ],
          'callout',
        ),
        p('O que é apagado:'),
        list([
          'a conta: email, nome, palavra-passe, telefone, idioma e preferências, e a ligação à tua conta Google, se entraste com o Google;',
          'os teus animais, com as fichas, o microchip, o boletim de saúde, o código QR da coleira e as leituras da coleira feitas por outras pessoas;',
          'as tuas fotografias (também os ficheiros guardados), publicações, comentários, gostos, quem segues, bloqueios e as denúncias que fizeste;',
          'os teus alertas de desaparecimento, com os avistamentos que outras pessoas lá deixaram, e os teus registos de animais encontrados;',
          'a zona de alertas, os telemóveis registados para notificações, a caixa de notificações e as sessões;',
          'a página e o pedido da tua organização, se tiveres um;',
          'as mensagens que enviaste, em todas as conversas, e as notificações de mensagem com o teu nome que outras pessoas receberam. As conversas que começaram num alerta, num registo de animal encontrado ou numa coleira teus são apagadas por inteiro, também para a outra pessoa.',
        ]),
        p([
          'Apagar a conta Patudos não apaga a tua conta Google; podes retirar o acesso do Patudos em ',
          {
            href: 'https://myaccount.google.com/connections',
            text: 'myaccount.google.com/connections',
          },
          '.',
        ]),
        p('O que fica, sem te identificar:'),
        list([
          'Os avistamentos e os "Tenho este animal" que deixaste nos alertas de outras pessoas, e o que registaste na página da coleira de um animal de outra pessoa, ficam para o dono desse animal saber que alguém o viu ou o teve — mas anonimizados: sem ligação à tua conta, sem nota, mensagem, telefone nem hash do endereço IP, e com o local trocado pelo ponto aproximado (na coleira, sem local nenhum).',
          'Nas conversas que outra pessoa começou, as mensagens dela ficam e tu apareces como utilizador eliminado.',
          'Os avisos sobre os teus alertas que já tinham sido entregues a outras pessoas (por exemplo, "Bolinhas desapareceu a 2 km de ti") ficam na caixa de notificações delas.',
          'As denúncias que outras pessoas fizeram sobre conteúdo teu ficam no registo de moderação.',
          'As cópias de segurança da base de dados guardam os dados apagados até serem substituídas: 14 dias no servidor e [PRAZO DA CÓPIA EXTERNA] na cópia fora do servidor. Só servem para repor o serviço depois de uma falha.',
        ]),
        p(
          'Apagar dados sem apagar a conta: na app podes apagar publicações, comentários, animais (com os seus alertas, boletim e leituras da coleira; um animal com um alerta ativo só pode ser apagado depois de resolveres ou cancelares o alerta), registos do boletim e a tua organização, e desligar a zona de alertas. Para apagar outros dados — por exemplo, um registo de animal encontrado — escreve para o mesmo endereço.',
        ),
      ],
    },
    {
      id: 'dados',
      heading: 'Que dados tratamos e porquê',
      blocks: [
        p([
          'Os fundamentos são os do artigo 6.º, n.º 1, do RGPD: ',
          { strong: 'contrato' },
          ' (alínea b) — o dado é preciso para o serviço que pediste ao criar conta ou ao usar uma funcionalidade) e ',
          { strong: 'interesse legítimo' },
          ' (alínea f) — segurança, prevenção de abusos e funcionamento do serviço, ponderados com os teus direitos; podes opor-te, ver ',
          rightsLink,
          ').',
        ]),
        p(
          'Não pedimos categorias especiais de dados (artigo 9.º do RGPD). O boletim de saúde é sobre os teus animais, não sobre ti.',
        ),
        dataTable('Conta', [
          [
            'Email',
            'Iniciar sessão, recuperar a palavra-passe e avisar-te quando a conta é ligada ao Google. Só é mostrado a outra pessoa no chat se ligares a partilha nessa conversa, e aos administradores quando analisam um pedido de organização.',
            CONTRACT,
            WHILE_ACCOUNT,
          ],
          [
            'Nome a mostrar e fotografia de perfil',
            'Identificar-te como autor do que publicas. São públicos.',
            CONTRACT,
            WHILE_ACCOUNT,
          ],
          [
            'Palavra-passe',
            "Autenticação. Guardamos só um hash (argon2id), nunca a palavra-passe. Se entraste só com o Google, não há palavra-passe. Se ligares o Google a uma conta que já tinha palavra-passe, apagamos essa palavra-passe, terminamos as outras sessões e avisamos-te por email; podes definir outra em 'Esqueci-me da palavra-passe'.",
            CONTRACT,
            WHILE_ACCOUNT,
          ],
          [
            "Conta Google ligada (se usares 'Continuar com o Google')",
            'Identificador da tua conta Google, para te reconhecer quando entras. Recebemos também o email, a indicação de que o Google o confirmou, o nome e, em contas Google Workspace, o domínio da organização (usado para decidir se ligamos a uma conta Patudos com o mesmo email, e não guardado). O token do Google traz ainda o endereço da tua fotografia de perfil, que não usamos nem guardamos. Não temos acesso a mais nada da tua conta Google.',
            CONTRACT,
            WHILE_ACCOUNT,
          ],
          [
            'Telefone (opcional)',
            'Contacto entre o dono e quem encontra o animal. Só aparece no chat, se ligares a partilha nessa conversa.',
            CONTRACT,
            WHILE_ACCOUNT,
          ],
          [
            'Idioma e preferência de lembretes de saúde',
            'Língua da app, das notificações e dos emails; ligar ou desligar os lembretes.',
            CONTRACT,
            WHILE_ACCOUNT,
          ],
          [
            'Tipo de conta, papel e estado (ativa ou suspensa)',
            'Permissões e moderação.',
            `${CONTRACT} e interesse legítimo`,
            `${WHILE_ACCOUNT}, também se for suspensa`,
          ],
          [
            'Data e versão dos termos aceites',
            'Provar que versão dos termos aceitaste ao criar a conta.',
            LEGITIMATE,
            WHILE_ACCOUNT,
          ],
          [
            'Sessões e códigos de recuperação da palavra-passe',
            'Manter a sessão iniciada, detetar o uso de uma sessão roubada e repor a palavra-passe. Guardados só como hash.',
            `${CONTRACT} e interesse legítimo`,
            'Uma sessão é válida durante 30 dias e um código durante 15 minutos; os registos ficam enquanto a conta existir.',
          ],
        ]),
        dataTable('Animais, perfil e rede social', [
          [
            'Ficha do animal: nome, espécie, raça, sexo, data de nascimento, porte, cores, sinais particulares, esterilização',
            'Perfil do animal e comparação automática com animais encontrados.',
            CONTRACT,
            'Até apagares o animal ou a conta',
          ],
          [
            'Microchip',
            'Identificar o animal. Só tu o vês.',
            CONTRACT,
            'Até apagares o animal ou a conta',
          ],
          [
            'Fotografias',
            'Perfis, publicações, alertas e registos de animais encontrados. Ao processá-las retiramos os metadados (EXIF), incluindo a localização GPS, e não guardamos o original.',
            CONTRACT,
            ['Até apagares o conteúdo em que aparecem ou a conta (ver ', retentionLink, ')'],
          ],
          [
            'Publicações, comentários e a localização aproximada de cada publicação',
            'Rede social e feed "Perto de ti".',
            CONTRACT,
            'Até as apagares ou apagares a conta',
          ],
          ['Gostos, quem segues e bloqueios', 'Rede social e segurança.', CONTRACT, WHILE_ACCOUNT],
          [
            'Denúncias que fazes (motivo e detalhes)',
            'Moderação.',
            LEGITIMATE,
            'Enquanto a tua conta existir',
          ],
        ]),
        dataTable('Perdidos & Achados', [
          [
            'Alerta de desaparecimento: animal, data e último local visto (exato), descrição, recompensa, fotografias',
            'Encontrar o animal. O alerta é público enquanto está ativo.',
            CONTRACT,
            'Até apagares o animal ou a conta',
          ],
          [
            'Avistamentos e "Tenho este animal": local exato e local aproximado, data, nota, fotografia, telefone de contacto (no "Tenho este animal")',
            'Ajudar o dono a encontrar o animal.',
            'Contrato (com conta) ou interesse legítimo (sem conta, no site)',
            'Enquanto o alerta existir',
          ],
          [
            'Registo de animal encontrado: espécie, porte, cores, sexo, com quem está, nota, local exato e local aproximado, data, fotografias',
            'Devolver o animal ao dono e comparar automaticamente com os alertas.',
            CONTRACT,
            'Até apagares a conta, também depois de resolvido',
          ],
          [
            '"Encontrei este animal" na página da coleira: mensagem, telefone e local (todos opcionais)',
            'Avisar o dono.',
            'Contrato (com conta) ou interesse legítimo (sem conta)',
            'Até o dono apagar o animal ou a conta',
          ],
          [
            'Zona de alertas: um ponto já deslocado e um raio de 1 a 20 km',
            'Avisar-te de animais desaparecidos e encontrados perto de ti.',
            CONTRACT,
            `${WHILE_ACCOUNT}; podes desligá-la quando quiseres`,
          ],
          [
            'Localização do telemóvel',
            'Mostrar o que está perto de ti e sugerir o local nos formulários.',
            CONTRACT,
            'Não é guardada, exceto o ponto que confirmas num formulário',
          ],
          [
            'Localização do navegador, no site (só se a autorizares)',
            'Pôr o marcador nos formulários sem conta e mostrar os veterinários e abrigos mais próximos de quem encontrou um animal.',
            LEGITIMATE,
            'Não é guardada, exceto o ponto que confirmas num formulário',
          ],
        ]),
        dataTable('Mensagens e notificações', [
          [
            'Mensagens do chat',
            'Combinar a devolução do animal.',
            CONTRACT,
            'Até apagares a conta; a conversa inteira desaparece se a pessoa dona do alerta, do registo ou do animal apagar a conta',
          ],
          [
            'Partilha do telefone e do email, por conversa',
            'Mostrar os teus contactos à outra pessoa, só se o escolheres.',
            CONTRACT,
            'Enquanto a conversa existir',
          ],
          [
            'Caixa de notificações (avisos com nomes de animais e de pessoas e pré-visualizações de mensagens)',
            'Avisos dentro da app.',
            CONTRACT,
            WHILE_ACCOUNT,
          ],
          [
            'Identificador de notificações do telemóvel (token de push)',
            'Enviar notificações para o teu telemóvel.',
            CONTRACT,
            'Até terminares sessão nesse telemóvel com rede, repores a palavra-passe, o serviço de notificações o dar como inválido ou apagares a conta. Se terminares sessão sem rede, o telemóvel pode continuar a receber notificações até uma destas coisas acontecer',
          ],
        ]),
        dataTable('Boletim de saúde', [
          [
            'Vacinas, desparasitações, consultas, medicação, peso, notas e próximas datas',
            'Boletim do animal e lembretes. Só tu o vês; os administradores também não.',
            CONTRACT,
            'Até apagares o registo, o animal ou a conta',
          ],
          [
            'Registo dos lembretes já enviados',
            'Não repetir o mesmo lembrete.',
            CONTRACT,
            '30 dias',
          ],
        ]),
        dataTable('Organizações (associações, abrigos, canis e veterinários)', [
          [
            'Nome, tipo, descrição, morada, localização, telefone, site, email de contacto, horário e logótipo',
            'Página pública e selo de organização verificada.',
            CONTRACT,
            'Até retirares o pedido ou apagares a conta',
          ],
          [
            'NIF (opcional)',
            'Verificar a organização e prevenir fraudes. Nunca é público.',
            `${CONTRACT} e interesse legítimo`,
            'Até retirares o pedido ou apagares a conta',
          ],
          [
            'Estado da verificação e motivo de uma recusa',
            'Gerir a verificação.',
            LEGITIMATE,
            'Até retirares o pedido ou apagares a conta',
          ],
        ]),
        dataTable('Segurança e diagnóstico', [
          [
            'Endereço IP',
            'Limitar o número de pedidos e travar abusos. Não é guardado: fica só na memória do servidor durante a janela do limite.',
            LEGITIMATE,
            'Só durante a janela do limite',
          ],
          [
            'Hash do endereço IP nos formulários usados sem conta (calculado com uma chave secreta; sem ela não se recupera o IP)',
            'Prevenir abusos dos formulários anónimos.',
            LEGITIMATE,
            'Enquanto o avistamento ou a leitura da coleira existir',
          ],
          [
            'Registos técnicos do servidor: método, endereço do pedido sem parâmetros, resultado, hash do IP',
            'Operação e segurança.',
            LEGITIMATE,
            '14 dias, no máximo',
          ],
          [
            'Relatórios de erro (Sentry): descrição técnica do erro, modelo e sistema do telemóvel, versão da app, ecrãs visitados e endereços dos pedidos sem parâmetros',
            'Corrigir falhas.',
            LEGITIMATE,
            '[PRAZO DO SENTRY]',
          ],
        ]),
        p(
          'Comparação automática: quando crias um alerta ou registas um animal encontrado, a app compara-os por regras (espécie, porte, cores, sexo, distância e datas) e sugere possíveis correspondências ao dono do alerta e a quem encontrou o animal. É só uma sugestão para pessoas decidirem; não há decisões automáticas com efeitos jurídicos sobre ti (artigo 22.º do RGPD).',
        ),
        p(
          'Os administradores veem contagens agregadas (por exemplo, quantos alertas acabam em reencontro). São calculadas no momento a partir dos dados existentes, não identificam ninguém e não são guardadas. O que é apagado (a conta, os seus animais e alertas) deixa de contar; os avistamentos anonimizados que ficam continuam a contar como números.',
        ),
      ],
    },
    {
      id: 'publico',
      heading: 'O que é público e o que nunca é',
      blocks: [
        {
          type: 'table',
          caption: 'Quem vê cada dado',
          columns: ['Dado', 'Quem vê'],
          rows: [
            [
              'Nome a mostrar, fotografia de perfil, animais, publicações e comentários',
              'Outros utilizadores da app (as publicações podem ser só para seguidores). No site só aparecem nas páginas de alertas, coleiras e organizações.',
            ],
            [
              'Alerta de desaparecimento ativo, com o último local visto exato',
              'Qualquer pessoa, também no site, para quem vir o animal poder avisar. O formulário avisa: se foi em casa, marca a rua mais próxima.',
            ],
            [
              'Alerta já resolvido como encontrado',
              'Continua público, mas sem o local, sem a recompensa e sem os avistamentos.',
            ],
            [
              'Avistamentos e animais encontrados',
              'Público só o local aproximado (100 a 300 m ao lado do real) e a nota. O local exato de um avistamento só o vê o dono do alerta; o de um animal encontrado, só quem o registou e, depois de lhe responder no chat, o dono de um alerta ativo com correspondência.',
            ],
            ['"Tenho este animal" e o que se escreve na página da coleira', 'Só o dono do animal.'],
            [
              'Página e morada de uma organização verificada',
              'Qualquer pessoa, também no site (é um serviço aberto ao público).',
            ],
            ['Zona de alertas', 'Ninguém, nem tu: o ponto guardado já está deslocado.'],
            [
              'Microchip, email, telefone, boletim de saúde, NIF de uma organização',
              'Nunca são públicos. O email e o telefone só aparecem no chat se ligares a partilha nessa conversa.',
            ],
          ],
        },
      ],
    },
    {
      id: 'localizacao',
      heading: 'Localização',
      blocks: [
        p(
          'A app só pede a localização quando precisa dela e explica antes para quê. A autorização é só "durante a utilização da app": não usamos a localização em segundo plano.',
        ),
        list([
          'Feed "Perto de ti" e mapa: a tua posição vai em cada pedido para escolher o que mostrar e não é guardada; os registos do servidor cortam esses parâmetros.',
          'Formulários (alerta, avistamento, animal encontrado, coleira): a posição só sugere o local; o que fica guardado é o ponto que confirmas no mapa.',
          'Zona de alertas: guardamos um ponto deslocado e arredondado a uma grelha de 100 m, que fica entre cerca de 80 e 320 m do local real e é sempre igual para a mesma zona, para que várias gravações não revelem a tua morada.',
          'Publicações: reduzimos a posição a uma quadrícula de 500 m e deslocamo-la de forma fixa para essa quadrícula; o ponto guardado fica entre cerca de 200 m e 1,1 km do local real, é igual para todas as tuas publicações na mesma quadrícula, e só mostramos a distância arredondada ao quilómetro.',
          'Avistamentos e animais encontrados: além do ponto exato guardamos um ponto aproximado, deslocado 100 a 300 m, que é o único público.',
        ]),
        p(
          'Podes retirar a autorização a qualquer momento nas definições do telemóvel. A app continua a funcionar sem ela; nos formulários marcas o local no mapa.',
        ),
        p(
          'No site, a localização só é pedida pelo navegador quando tocas num botão que a usa, e podes recusar:',
        ),
        list([
          'Formulários "Vi este animal" e "Encontrei este animal": a posição só põe o marcador no mapa; o que é enviado e guardado é o ponto que confirmas, como na app.',
          '"Ver veterinários perto de mim", na página da coleira: a posição é arredondada a cerca de 100 m (3 casas decimais) antes de sair do servidor do site, serve só para escolher os locais mais próximos e não é guardada nem registada.',
        ]),
      ],
    },
    {
      id: 'partilha',
      heading: 'Com quem partilhamos dados',
      blocks: [
        p(
          'Não vendemos dados e não há publicidade nem serviços de analítica na app ou no site. Os dados só saem do nosso servidor para estes destinos:',
        ),
        {
          type: 'table',
          caption: 'Subcontratantes e terceiros',
          columns: ['Quem', 'O que recebe', 'Quando', 'Papel'],
          rows: [
            [
              '[FORNECEDOR DE ALOJAMENTO]',
              'Tudo o que está na base de dados (servidor e cópias de segurança no servidor).',
              'Sempre',
              'Subcontratante',
            ],
            [
              '[FORNECEDOR DE ARMAZENAMENTO]',
              'Fotografias.',
              'Ao enviar fotografias',
              'Subcontratante',
            ],
            [
              '[FORNECEDOR DA CÓPIA EXTERNA]',
              'Cópia de segurança da base de dados fora do servidor.',
              'Todos os dias',
              'Subcontratante',
            ],
            [
              '[FORNECEDOR DE EMAIL]',
              'O teu email, o código de recuperação da palavra-passe e o aviso de ligação ao Google.',
              'Quando pedes para repor a palavra-passe ou ligas a conta ao Google',
              'Subcontratante',
            ],
            [
              'Expo (650 Industries, Inc., EUA) — serviço de notificações push',
              'O identificador de notificações do telemóvel e o conteúdo de cada notificação (título, texto e dados para abrir o ecrã certo, que podem incluir nomes e os primeiros 80 caracteres de uma mensagem).',
              'Em cada notificação push',
              'Subcontratante',
            ],
            [
              'Google — Firebase Cloud Messaging',
              'O mesmo que a Expo: é por onde as notificações chegam aos telemóveis Android.',
              'Em cada notificação push',
              'Subcontratante',
            ],
            [
              'Google — Iniciar sessão com o Google (Google Sign-In na app)',
              "O que fazes no ecrã de contas do Google, a identificação do Patudos e os dados do telemóvel que os serviços do Google Play usam. Só quando tocas em 'Continuar com o Google' ou confirmas o apagamento da conta com o Google. O nosso servidor não envia dados teus à Google.",
              'Quando entras ou confirmas o apagamento com o Google',
              [
                'Responsável independente pela autenticação, segundo a ',
                {
                  href: 'https://policies.google.com/privacy',
                  text: 'Política de Privacidade da Google',
                },
              ],
            ],
            [
              'Google — Google Maps SDK para Android (mapas da app)',
              'Segundo a Google: o endereço IP do telemóvel, metadados dos pedidos, um identificador pseudónimo do SDK, falhas do SDK e a forma como mexes no mapa.',
              'Nos ecrãs com mapa',
              [
                'Responsável independente, para os fins descritos na ',
                {
                  href: 'https://developers.google.com/maps/documentation/android-sdk/play-data-disclosure',
                  text: 'divulgação da Google',
                },
              ],
            ],
            [
              'OpenStreetMap Foundation (Reino Unido) — mapas do site',
              'O endereço IP e o navegador de quem visita uma página do site com mapa, e a zona do mapa pedida.',
              'Nas páginas de alertas, coleiras e organizações com mapa',
              'Terceiro independente',
            ],
            [
              'Sentry (Functional Software, Inc.)',
              'Relatórios de erro, como descritos em "Que dados tratamos". Não recebe o teu nome, email, localização, mensagens nem o conteúdo dos pedidos.',
              'Quando há um erro',
              'Subcontratante',
            ],
          ],
        },
        p(
          'Quando tocas em "Como chegar", o local de destino abre na app ou no site de mapas que escolheres; a partir daí aplica-se a política desse serviço.',
        ),
        p(
          'Podemos ter de comunicar dados às autoridades quando a lei o exigir (artigo 6.º, n.º 1, alínea c), do RGPD).',
        ),
      ],
    },
    {
      id: 'transferencias',
      heading: 'Transferências para fora da União Europeia',
      blocks: [
        list([
          'Expo e Google (notificações push, mapas da app e início de sessão com o Google) podem tratar dados nos Estados Unidos. Mecanismo: [MECANISMO DE TRANSFERÊNCIA].',
          'O servidor de mapas da OpenStreetMap Foundation fica no Reino Unido, país com decisão de adequação da Comissão Europeia.',
          'Relatórios de erro (Sentry): [REGIÃO DO SENTRY].',
        ]),
        p('Podes pedir-nos uma cópia das garantias aplicáveis através de [EMAIL DE PRIVACIDADE].'),
      ],
    },
    {
      id: 'conservacao',
      heading: 'Por quanto tempo guardamos os dados',
      blocks: [
        p(
          'Regra geral, os dados ficam enquanto a conta existir e são apagados quando a apagas. Em pormenor:',
        ),
        list([
          [
            'Quase tudo é apagado com a conta, como descrito em ',
            deleteAccountLink,
            '. Não temos ainda prazos automáticos para apagar dados antigos de uma conta ativa ou suspensa: ficam enquanto a conta existir.',
          ],
          'Sessões: válidas durante 30 dias; códigos de recuperação da palavra-passe: válidos durante 15 minutos. Os registos de sessões e códigos expirados ficam enquanto a conta existir.',
          'Registo dos lembretes de saúde já enviados: 30 dias.',
          'Alertas, avistamentos e leituras da coleira: enquanto existirem o animal e a conta do dono. Um alerta resolvido como encontrado continua público, sem o local.',
          'Registos de animais encontrados: até apagares a conta, também depois de resolvidos.',
          'Fotografias: até apagares a publicação, o animal ou a conta, ou até trocares ou retirares a fotografia de perfil ou o logótipo da organização. Uma fotografia que aparece em mais do que um sítio (por exemplo, no alerta e na publicação de reencontro) só é apagada quando deixar de aparecer em todos. As fotografias que envias e não chegas a usar, e os originais de envios que não chegaram ao fim, são apagados ao fim de 7 dias.',
          'Registos técnicos do servidor: 14 dias, no máximo.',
          'Cópias de segurança da base de dados: 14 dias no servidor; [PRAZO DA CÓPIA EXTERNA] na cópia fora do servidor.',
          'Relatórios de erro (Sentry): [PRAZO DO SENTRY].',
          'Emails de recuperação da palavra-passe e de aviso de ligação ao Google: o prazo de conservação do [FORNECEDOR DE EMAIL].',
        ]),
      ],
    },
    {
      id: 'direitos',
      heading: 'Os teus direitos',
      blocks: [
        list([
          'Acesso e portabilidade: Perfil → Exportar os meus dados gera um ficheiro JSON com todos os teus dados pessoais e as ligações para as tuas fotografias.',
          'Retificação: Editar perfil (nome, fotografia, telefone e idioma), e cada animal, publicação ou registo na própria app. Para mudar o email, escreve-nos.',
          ['Apagamento: ', deleteAccountLink, '.'],
          'Limitação do tratamento e oposição ao que fazemos por interesse legítimo: escreve-nos e explica a tua situação.',
          'Retirar uma autorização: localização, notificações e fotografias nas definições do telemóvel; a zona de alertas e os lembretes de saúde na app.',
          [
            'Reclamação: podes apresentar reclamação à Comissão Nacional de Proteção de Dados (CNPD), ',
            { href: 'https://www.cnpd.pt', text: 'www.cnpd.pt' },
            '.',
          ],
        ]),
        p(
          'Para exercer qualquer direito escreve para [EMAIL DE PRIVACIDADE]. Respondemos no prazo de um mês, prorrogável nos casos previstos no artigo 12.º, n.º 3, do RGPD.',
        ),
      ],
    },
    {
      id: 'menores',
      heading: 'Idade mínima',
      blocks: [
        p([
          'O Patudos destina-se a pessoas com [IDADE MÍNIMA] anos ou mais (ver os ',
          { href: LEGAL_PATHS.terms, text: 'Termos de utilização' },
          '). A app tem chat com desconhecidos e alertas com locais públicos, por isso não é feita para crianças. Se souberes que uma criança criou conta, avisa-nos e apagamo-la.',
        ]),
      ],
    },
    {
      id: 'seguranca',
      heading: 'Segurança',
      blocks: [
        list([
          'Comunicações cifradas (HTTPS) entre a app, o site e o servidor.',
          'Palavras-passe, sessões e códigos guardados só como hash (argon2id nas palavras-passe).',
          'Fotografias sem metadados: retiramos o EXIF, incluindo a localização GPS, e não guardamos o original.',
          'Locais públicos aproximados e zona de alertas deslocada, como descrito em "Localização".',
          'Endereço IP nunca guardado em claro; nos registos e nos formulários anónimos, só um hash.',
          'Sem publicidade, sem serviços de analítica e sem identificadores de publicidade.',
          'Acesso aos dados de cada pessoa verificado no servidor: o que é privado não chega a quem não o pode ver.',
        ]),
      ],
    },
    {
      id: 'cookies',
      heading: 'Cookies e armazenamento no dispositivo',
      blocks: [
        p(
          'O site não usa cookies nem armazenamento local do navegador, por isso não te pede consentimento para cookies.',
        ),
        p(
          'A app guarda no telemóvel, de forma protegida, a sessão, o teu perfil e o idioma; e, no armazenamento da app, os envios feitos sem rede à espera de ligação (com cópias das fotografias), as preferências do mapa e o registo de alguns avisos já tratados. Os envios pendentes são apagados quando terminas sessão; se a sessão terminar sem seres tu a sair (por exemplo, depois de repores a palavra-passe), ficam guardados no telemóvel para serem enviados quando voltares a entrar com a mesma conta.',
        ),
      ],
    },
    {
      id: 'alteracoes',
      heading: 'Alterações a esta política',
      blocks: [
        p(
          'Quando mudarmos esta política atualizamos a data e a versão no topo da página. Mudanças importantes são avisadas [COMO SE AVISAM ALTERAÇÕES].',
        ),
      ],
    },
  ],
};
