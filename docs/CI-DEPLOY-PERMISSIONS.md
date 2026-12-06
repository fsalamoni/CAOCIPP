# Permissões GCP necessárias para o CI

O deploy automático (`.github/workflows/deploy.yml`) usa a **service account** configurada no secret `FIREBASE_SERVICE_ACCOUNT`.

## Para que a Cloud Function `checkPartnershipNoticeDeadlines` funcione

A Cloud Function agendada (`functions-v2/src/scheduled/checkPartnershipNoticeDeadlines.ts`) precisa de permissão para criar e atualizar o job do Cloud Scheduler associado.

A SA do CI precisa do papel:

- **Cloud Scheduler Admin** (`roles/cloudscheduler.admin`)

Este papel dá as permissões:
- `cloudscheduler.jobs.create`
- `cloudscheduler.jobs.update`
- `cloudscheduler.jobs.delete`
- `cloudscheduler.jobs.run`
- `cloudscheduler.jobs.pause`
- `cloudscheduler.jobs.resume`

## Como conceder

1. Acessar: https://console.cloud.google.com/iam-admin/iam?project=protagonista-rpg
2. Localizar a service account (ex: `consultas-cao@protagonista-rpg.iam.gserviceaccount.com`)
3. Clicar em "Edit" (lápis)
4. Clicar em "Add another role"
5. Selecionar "Cloud Scheduler Admin"
6. Salvar

## Estado atual

- **Avisos automáticos das Parcerias**: schema, UI e backend ativos em produção.
- **Cloud Function agendada `checkPartnershipNoticeDeadlines`**: **exportada** em `functions-v2/src/index.ts` desde 19/08/2026, e os deploys de `main` concluem com sucesso (último verificado: 23/09/2026). Quando as functions vão ser publicadas, o workflow remove antes toda função agendada declarada no código (`export const X = onSchedule(`; hoje no ar: esta, `verificarUsoDiario`, `secretariaAlertaPrazos` e, desde 02/12/2026, `laboratorioFilaAcervo`), com o job do Scheduler, por `.github/scripts/delete_scheduler_job.py`, e o deploy as recria: a conta do CI consegue *criar* função agendada, mas não *atualizar* (o Firebase lê a permissão de quem chama o serviço do Cloud Run, `run.services.getIamPolicy`, que a conta não tem). Em 01/12/2026 tirar esse passo fez a publicação falhar em "Failed to set invoker" em cada agendada que mudou. Para dispensar o passo: dar à conta do CI o papel *Cloud Run Admin* e removê-lo do workflow.
- **Limpeza de imagens das functions**: depois de publicar as functions, o workflow roda `firebase functions:artifacts:setpolicy --location southamerica-east1 --days 3 --force`. Se a conta de serviço não puder mexer no Artifact Registry (papel *Artifact Registry Administrator*), o passo só avisa e a publicação segue.
- **Issues automáticas**: falha da publicação abre a issue "Publicação em produção falhou"; falha do CI no `main` abre "Testes falharam no main". Usam o `GITHUB_TOKEN` com `issues: write`, sem papel extra no Google.
- **Outras três agendadas** (`autoEscalateStalledUrgent`, `sendDailyUrgentSummary`, `sendWeeklyOrgReport`) continuam **comentadas** em `functions-v2/src/index.ts`. Para reativá-las: confirmar que a API `cloudscheduler.googleapis.com` está habilitada e a conta de serviço tem *Cloud Scheduler Admin*, descomentar as exportações e fazer o deploy.

## Para os serviços de documento (Cloud Run)

O workflow **Serviços de documento** (`.github/workflows/servicos-documento.yml`, ver [SERVICOS_DOCUMENTOS.md](./SERVICOS_DOCUMENTOS.md)) usa a mesma conta do `FIREBASE_SERVICE_ACCOUNT`, que precisa de:

- APIs ligadas: **Cloud Run Admin API** (`run.googleapis.com`) e **Artifact Registry API** (`artifactregistry.googleapis.com`);
- papéis: **Cloud Run Admin** (`roles/run.admin`), **Service Account User** (`roles/iam.serviceAccountUser`) e **Artifact Registry Administrator** (`roles/artifactregistry.admin`, também usado pela limpeza de imagens acima).

Sem isso, o workflow termina verde com o aviso "Serviços de documento não implantados", dizendo o que falta, e não muda nada. Com o Cloud Run Admin dado, o passo que recria as funções agendadas no deploy pode sair (ver acima).

## Para o sensor de uso e custo (tela Custos e uso e ocorrências de custo)

A conta de serviço **das functions** (não a do CI) precisa ler o Cloud Monitoring: papel **Monitoring Viewer** (`roles/monitoring.viewer`), com a API `monitoring.googleapis.com` habilitada. Sem isso a tela Custos e uso mostra o motivo, e o sensor abre a ocorrência alta "O sensor de uso e custo não consegue ler o Google Cloud". Ver [OCORRENCIAS.md](./OCORRENCIAS.md).

## Histórico de deploys que falharam por permissão

- PR #78 (SHA 030d368): API habilitada mas SA sem `cloudscheduler.jobs.update` → função criada, job falhou
- PR #83 (SHA 8a319f9): tentou deletar job via gcloud mas SA sem `cloudscheduler.jobs.delete`
