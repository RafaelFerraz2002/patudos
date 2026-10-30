import { LEGAL_PATHS } from '@patudos/shared';
import type { LegalBlock, LegalDocument, LegalList, LegalText } from './types';

/*
 * Terms of use (pt-PT). A draft for the lawyer (docs/superpowers/plans/2026-10-30-launch-pack.md
 * §7.3): what the service does is checked against the code (moderation actions in
 * apps/api/src/moderation/reports.service.ts, organizations in organizations/org-state.ts);
 * the legal clauses the code cannot decide are placeholders.
 */

const p = (text: LegalText): LegalBlock => ({ type: 'paragraph', text });
const list = (items: LegalText[]): LegalList => ({ type: 'list', items });

const privacyLink = { href: LEGAL_PATHS.privacy, text: 'Política de privacidade' };
const deleteAccountLink = { href: LEGAL_PATHS.deleteAccount, text: 'Apagar a conta' };
const publicLink = { href: `${LEGAL_PATHS.privacy}#publico`, text: 'o que é público' };

export const termsOfUse: LegalDocument = {
  title: 'Termos de utilização',
  description:
    'As regras de utilização da app e do site Patudos: conta, conduta, conteúdo, Perdidos & Achados, organizações e moderação.',
  intro: [
    [
      'Estes termos regulam a utilização da app Patudos e do site. Ao criar conta aceitas estes termos e confirmas que leste a ',
      privacyLink,
      '. Se não concordares, não cries conta.',
    ],
    'Quem usa o site sem conta (por exemplo, para dizer que viu um animal) também tem de cumprir as regras de conduta e de conteúdo destes termos.',
  ],
  sections: [
    {
      id: 'objeto',
      heading: 'O serviço',
      blocks: [
        p(
          'O Patudos, de [NOME DO RESPONSÁVEL], é uma app gratuita para quem tem animais de estimação: perfis dos animais, uma rede social, um boletim de saúde e Perdidos & Achados — alertas de desaparecimento, avistamentos, registos de animais encontrados, correspondências automáticas, chat e coleiras com código QR. O site mostra as páginas públicas de alertas, coleiras e organizações verificadas.',
        ),
        p(
          'A app não tem publicidade nem compras. O Patudos põe as pessoas em contacto, mas não é parte do que os utilizadores combinam entre si.',
        ),
        p(
          'Podemos mudar ou deixar de oferecer funcionalidades. Se terminarmos o serviço, avisamos com antecedência razoável para poderes exportar os teus dados.',
        ),
      ],
    },
    {
      id: 'conta',
      heading: 'A tua conta',
      blocks: [
        list([
          'Tens de ter pelo menos [IDADE MÍNIMA] anos.',
          'Os dados da conta têm de ser verdadeiros, e o nome a mostrar não pode fazer-se passar por outra pessoa ou organização.',
          'Uma conta por pessoa. Contas de organização só para a própria organização (associação, abrigo, canil municipal ou veterinário), geridas por quem a pode representar.',
          'Guarda a palavra-passe só para ti: és responsável pelo que for feito com a tua conta. Se suspeitares de uso indevido, muda-a em "Esqueci-me da palavra-passe" e avisa-nos.',
        ]),
      ],
    },
    {
      id: 'organizacoes',
      heading: 'Organizações verificadas',
      blocks: [
        p(
          'Uma conta de organização pode pedir verificação. A equipa Patudos analisa cada pedido manualmente (nome, tipo e, se indicado, NIF) e, se o aprovar, a organização ganha uma página pública e o selo Verificado.',
        ),
        p(
          'O selo só indica que confirmámos que a conta pertence à organização indicada. Não é um aval, uma recomendação, uma certificação da qualidade dos serviços nem uma parceria com o Patudos.',
        ),
        p(
          'A verificação pode ser retirada a qualquer momento, com indicação do motivo — por exemplo, se os dados deixarem de corresponder à realidade ou se estes termos forem violados. Mudar o nome, o tipo ou o NIF volta a pôr a organização em análise.',
        ),
        p(
          'Cada organização é responsável pelo que publica na sua página (contactos, horário, serviços) e por cumprir as obrigações da sua atividade.',
        ),
      ],
    },
    {
      id: 'conduta',
      heading: 'Regras de conduta',
      blocks: [
        p('No Patudos não é permitido:'),
        list([
          'criar alertas, avistamentos ou registos falsos, ou sobre animais de outra pessoa sem autorização dela;',
          'burlas: pedir dinheiro, pagamentos adiantados, dados bancários ou códigos para devolver um animal ou dar informações sobre ele;',
          'vender animais ou anunciar a sua venda;',
          'assediar, ameaçar ou insultar, publicar discurso de ódio, conteúdo sexual, violento, ilegal ou que mostre maus-tratos a animais;',
          'publicar dados pessoais de outras pessoas (moradas, telefones, fotografias de pessoas) sem autorização delas;',
          'usar os locais mostrados na app para seguir ou incomodar pessoas;',
          'spam, publicidade, contas falsas, automatizar pedidos ou contornar limites e medidas de segurança.',
        ]),
        p(
          'O Patudos nunca te pede pagamentos nem dados bancários por mensagem. Se alguém o fizer no chat, não pagues e denuncia a conta.',
        ),
      ],
    },
    {
      id: 'conteudo',
      heading: 'O teu conteúdo',
      blocks: [
        p(
          'O que publicas (fotografias, textos, alertas, avistamentos, mensagens) continua a ser teu. Dás ao Patudos uma licença gratuita e não exclusiva para o guardar, adaptar ao formato da app (por exemplo, reduzir fotografias) e mostrar dentro do serviço — incluindo nas páginas públicas do site e nos cartazes de alerta que gerares — enquanto o conteúdo estiver no serviço.',
        ),
        p(
          'Só publiques fotografias e textos que sejam teus ou que tenhas autorização para usar. Fotografias em que apareçam outras pessoas, só com o consentimento delas.',
        ),
        p([
          'Antes de publicares, vê ',
          publicLink,
          ': um alerta ativo mostra a qualquer pessoa o último local visto exato.',
        ]),
      ],
    },
    {
      id: 'perdidos-achados',
      heading: 'Perdidos & Achados',
      blocks: [
        p(
          'O Patudos ajuda a procurar, mas não garante que um animal seja encontrado, que os avisos cheguem a alguém ou a tempo, nem que as correspondências automáticas estejam certas. As notificações dependem de serviços de terceiros e das definições de cada telemóvel.',
        ),
        p(
          'Não verificamos os avistamentos, os registos de animais encontrados nem quem diz ter um animal. Confirma sempre: pede fotografias atuais e confirma o microchip num veterinário ou no canil municipal.',
        ),
        p(
          'Recompensas: o valor indicado num alerta é uma promessa entre utilizadores. O Patudos não processa pagamentos e não guarda, garante nem responde por recompensas. Nunca pagues antes de veres o animal e de confirmares que é o teu.',
        ),
        p(
          'Encontros: combina em locais públicos e movimentados, de dia e, se possível, acompanhado. Não partilhes a tua morada no chat e não te ponhas em perigo para recolher um animal.',
        ),
        p(
          'Em Portugal, cães, gatos e furões têm microchip obrigatório: um veterinário ou o canil municipal lê-o em poucos segundos e contacta o dono através do SIAC (Sistema de Informação de Animais de Companhia). Em caso de dúvida, fala com o canil municipal ou com as autoridades.',
        ),
      ],
    },
    {
      id: 'saude',
      heading: 'Boletim de saúde',
      blocks: [
        p(
          'O boletim de saúde é um registo pessoal que preenches tu. Não substitui o boletim sanitário oficial nem o aconselhamento de um médico veterinário, e o Patudos não verifica o que lá escreves.',
        ),
        p(
          'Os lembretes são enviados por melhor esforço: podem atrasar-se ou não chegar (por exemplo, sem rede, com as notificações desligadas ou por falha de um serviço de terceiros). Não confies só neles para vacinas ou tratamentos.',
        ),
      ],
    },
    {
      id: 'moderacao',
      heading: 'Denúncias e moderação',
      blocks: [
        p(
          'Qualquer utilizador pode denunciar publicações, comentários, perfis, animais, alertas, avistamentos e registos de animais encontrados, e bloquear outra pessoa.',
        ),
        p(
          'A equipa Patudos analisa as denúncias e pode arquivá-las, retirar o conteúdo (uma publicação ou um comentário fica oculto, um alerta é cancelado, um registo de animal encontrado é fechado, um avistamento é apagado) ou suspender a conta responsável.',
        ),
        p(
          'Uma conta suspensa não consegue iniciar sessão; os seus alertas ativos são cancelados, os seus registos de animais encontrados abertos são fechados, a zona de alertas é desligada e deixa de receber notificações. Quem fala com ela no chat passa a ver um aviso de que a conta foi suspensa.',
        ),
        p(
          'Se não concordares com uma decisão de moderação, contesta-a por email para [EMAIL DE CONTACTO], com os teus motivos; voltamos a analisá-la.',
        ),
      ],
    },
    {
      id: 'fim',
      heading: 'Apagar a conta',
      blocks: [
        p([
          'Podes apagar a conta a qualquer momento, na app ou por email (ver ',
          deleteAccountLink,
          '). O que é apagado e o que fica está na Política de privacidade.',
        ]),
        p(
          'As conversas que começaram num alerta, num registo de animal encontrado ou numa coleira teus são apagadas por inteiro, também para a outra pessoa. Da mesma forma, se a outra pessoa apagar a conta, perdes o histórico dessas conversas. Guarda fora da app o que precisares (por exemplo, um contacto combinado).',
        ),
        p(
          'Podemos suspender ou encerrar uma conta que viole estes termos (ver Denúncias e moderação).',
        ),
      ],
    },
    {
      id: 'responsabilidade',
      heading: 'Responsabilidade',
      blocks: [
        p(
          'Fazemos o possível para manter o serviço disponível e seguro, mas não garantimos que funcione sempre sem interrupções ou erros.',
        ),
        p(
          'Cada utilizador é responsável pelo que publica e pelo que combina com outros utilizadores, incluindo encontros, entregas de animais e recompensas.',
        ),
        p('[LIMITAÇÃO DE RESPONSABILIDADE — JURISTA]'),
        p(
          'Nada nestes termos limita os direitos que a lei te dá como consumidor e que não podem ser afastados por contrato.',
        ),
      ],
    },
    {
      id: 'lei',
      heading: 'Lei aplicável e litígios',
      blocks: [
        p('Estes termos regem-se pela lei portuguesa.'),
        p(
          'Para resolver litígios é competente [FORO], sem prejuízo das regras de competência que protegem os consumidores.',
        ),
        p([
          'Em caso de litígio de consumo podes recorrer a uma entidade de resolução alternativa de litígios: [ENTIDADE RAL] (Lei n.º 144/2015, de 8 de setembro). Mais informação no ',
          { href: 'https://www.consumidor.gov.pt', text: 'Portal do Consumidor' },
          '.',
        ]),
      ],
    },
    {
      id: 'alteracoes',
      heading: 'Alterações a estes termos',
      blocks: [
        p(
          'Podemos alterar estes termos, por exemplo quando a app ganha funcionalidades ou a lei muda. A data e a versão estão no topo da página, e as mudanças importantes são avisadas [COMO SE AVISAM ALTERAÇÕES]. Se não concordares com uma nova versão, podes apagar a conta.',
        ),
      ],
    },
    {
      id: 'contacto',
      heading: 'Contacto',
      blocks: [
        p(
          'Dúvidas sobre estes termos, contestação de decisões de moderação e outros assuntos: [EMAIL DE CONTACTO]. Privacidade e pedidos sobre os teus dados: [EMAIL DE PRIVACIDADE]. Responsável: [NOME DO RESPONSÁVEL], [MORADA DO RESPONSÁVEL].',
        ),
      ],
    },
  ],
};
