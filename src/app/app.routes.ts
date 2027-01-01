import { Routes } from '@angular/router';
import { Layout } from './components/layout/layout';
import { Home } from './pages/home/home';
import { UploadDocumentos } from './pages/upload-documentos/upload-documentos';
import { Dashboard } from './pages/dashboard/dashboard';
import { Membros } from './pages/membros/membros';
import { NovoMembro } from './pages/membros/novo-membro/novo-membro';
import { Perfil } from './pages/perfil/perfil';
import { Caixa } from './pages/caixa/caixa';
import { Afiliacao } from './pages/afiliacao/afiliacao';
import { NovaUnidade } from './pages/afiliacao/nova-unidade/nova-unidade';
import { SolicitacoesUnidades } from './pages/afiliacao/solicitacoes-unidades/solicitacoes-unidades';
import { VisualizarSolicitacao } from './pages/afiliacao/solicitacoes-unidades/visualizar-solicitacao/visualizar-solicitacao';
import { authGuard } from './core/guards/auth.guard';
import { ListagemUsuarios } from './pages/usuarios-plataforma/listagem-usuarios/listagem-usuarios';
import { NovoUsuario } from './pages/usuarios-plataforma/novo-usuario/novo-usuario';
import { Oficiais } from './pages/oficiais/oficiais';
import { NovoOficial } from './pages/oficiais/novo-oficial/novo-oficial';
import { SolicitacoesOficiais } from './pages/oficiais/solicitacoes-oficiais/solicitacoes-oficiais';
import { platformOwnerGuard } from './guards/platform-owner.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login/login')
        .then(m => m.Login)
  },
  {
    path: 'frequencia/:token',
    loadComponent: () =>
      import('./pages/frequencia/frequencia-publica/frequencia-publica')
        .then(m => m.FrequenciaPublica)
  },

  /*
   * Cadastro público de usuário.
   * Usa o mesmo componente da área administrativa.
   */
  {
    path: 'cadastro',
    component: NovoUsuario
  },

  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full'
  },

  {
    path: '',
    component: Layout,
    canActivate: [authGuard],
    children: [
      {
        path: 'home',
        component: Home
      },
      {
        path: 'upload-documentos',
        component: UploadDocumentos
      },
      {
        path: 'dashboard',
        component: Dashboard
      },
      {
        path: 'membros',
        component: Membros
      },
      {
        path: 'cadastro-membro',
        component: NovoMembro
      },
      {
        path: 'perfil',
        component: Perfil
      },
      {
        path: 'caixa',
        component: Caixa
      },
      {
        path: 'afiliacao',
        component: Afiliacao
      },
      {
        path: 'nova-unidade',
        component: NovaUnidade
      },
      {
        path: 'solicitacoes-unidades',
        component: SolicitacoesUnidades
      },
      {
        path: 'visualizar-solicitacao',
        component: VisualizarSolicitacao
      },
      {
        path: 'listagem-usuarios',
        component: ListagemUsuarios
      },
      {
        path: 'novo-usuario',
        component: NovoUsuario
      },
      {
        path: 'oficiais',
        component: Oficiais
      },
      {
        path: 'novo-oficial',
        component: NovoOficial
      },
      {
        path: 'solicitacoes-oficiais',
        component: SolicitacoesOficiais
      },
      {
        path: 'mapa-mundial',
        loadComponent: () =>
          import('./pages/mapa-mundial/mapa-mundial')
            .then(m => m.MapaMundial)
      },
      {
        path: 'igrejas-sedes',
        loadComponent: () =>
          import('./pages/igrejas-sedes/igrejas-sedes')
            .then(m => m.IgrejasSedes)
      },
      {
        path: 'estrutura-eclesiastica',
        loadComponent: () =>
          import('./pages/estrutura-eclesiastica/estrutura-eclesiastica')
            .then(m => m.EstruturaEclesiasticaPage)
      },
      {
        path: 'numeros-unidades',
        loadComponent: () =>
          import('./pages/numeros-unidades/numeros-unidades')
            .then(m => m.NumerosUnidades)
      },
      {
        path: 'unidade-visitas',
        loadComponent: () => import('./pages/unidade-visitas/unidade-visitas')
          .then(m => m.UnidadeVisitas)
      },
      {
        path: 'unidade-institucional',
        loadComponent: () => import('./pages/unidade-institucional/unidade-institucional')
          .then(m => m.UnidadeInstitucional)
      },
      {
        path: 'tesouraria',
        loadComponent: () =>
          import('./pages/tesouraria/tesouraria')
            .then(m => m.Tesouraria)
      },
      {
        path: 'chamadas',
        loadComponent: () =>
          import('./pages/em-desenvolvimento/em-desenvolvimento')
            .then(m => m.EmDesenvolvimento),
        data: { titulo: 'Chamadas' }
      },
      {
        path: 'agendas',
        loadComponent: () =>
          import('./pages/agendas/agendas')
            .then(m => m.Agendas)
      },
      {
        path: 'atas-reuniao',
        loadComponent: () =>
          import('./pages/atas-reuniao/atas-reuniao')
            .then(m => m.AtasReuniao)
      },
      {
        path: 'atas',
        redirectTo: 'atas-reuniao',
        pathMatch: 'full'
      },
      {
        path: 'relatorios',
        loadComponent: () =>
          import('./pages/em-desenvolvimento/em-desenvolvimento')
            .then(m => m.EmDesenvolvimento),
        data: { titulo: 'Relatórios' }
      },
      {
        path: 'gerenciamento-platform-owner/atualizar-ceps',
        canActivate: [platformOwnerGuard],
        loadComponent: () =>
          import('./pages/gerenciamento-platform-owner/atualizar-ceps/atualizar-ceps')
            .then(m => m.AtualizarCepsPagina)
      },
      {
        path: 'gerenciamento-platform-owner/versoes',
        canActivate: [platformOwnerGuard],
        loadComponent: () =>
          import('./pages/gerenciamento-platform-owner/controle-versao/controle-versao')
            .then(m => m.ControleVersaoPagina)
      },
      {
        path: 'frequencia',
        loadComponent: () =>
          import('./pages/frequencia/frequencia-recepcao/frequencia-recepcao')
            .then(m => m.FrequenciaRecepcao)
      },
      {
        path: 'frequencia-vice-presidente',
        loadComponent: () =>
          import('./pages/frequencia/frequencia-vice-presidente/frequencia-vice-presidente')
            .then(m => m.FrequenciaVicePresidente)
      }

    ]
  }
];
