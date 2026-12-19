# Architecture Decision Records

## ADR-055 — Renewable fenced job leases

**Status:** Accepted. Workers own jobs through a random token plus worker identity and expiry. Active mutations use a lease-scoped Prisma fence; renewal uses database time.

## ADR-056 — Durable bounded provider retries

**Status:** Accepted. Retryable provider errors are requeued with bounded backoff; workers never sleep while holding a lease.

## ADR-057 — Compiled expected migration

**Status:** Accepted. Readiness compares Prisma migration state with a release-controlled expected migration constant.

## ADR-058 — Render staging topology

**Status:** Accepted on 2026-11-13 by the product owner (D-1) for staging and the private beta, with two changes: transactional email uses the domain's own SMTP host (ADR-078) instead of Resend, and DNS stays with the current provider (`wtservers.com` nameservers, managed by the product owner) instead of Cloudflare. Monitoring vendor remains open. Not yet provisioned. Migration to Hetzner/Nodera is expected once Nodera is staging-validated.

- **Decision:** Use Render Frankfurt for the Next.js web service, independent background worker, hourly cron maintenance and paid managed PostgreSQL. Use Resend for transactional email, Better Stack for uptime/logs/alerts and Cloudflare for DNS.
- **Reason:** One provider covers the required long-running worker, cron, pre-deploy migration, health check and isolated PostgreSQL PITR recovery with low solo-operator complexity.
- **Alternatives:** Vercel plus a separate worker/database platform; Railway; Fly.io. These either increase provider boundaries or require more operational assembly for this MVP.
- **Migration cost:** services are portable Node processes and PostgreSQL; Render-specific state is confined to `render.yaml` and runbooks.
- **Approval gate:** provisioning, checkout pricing, domain ownership, data region, DPA and restore test.

## Template

```text
ADR-NNN: Title
Status: Proposed | Accepted | Superseded
Context:
Decision:
Alternatives:
Consequences:
Migration considerations:
Solo-developer impact:
Review trigger:
```

## Initial proposed ADRs

| ADR | Decision | Main consequence |
|---|---|---|
| 001 | Modular monolith: Next.js app + separately executable worker | Simple deployment/code sharing; no microservices |
| 002 | PostgreSQL authoritative store | Strong relational ownership/transactions; managed vendor TBD |
| 003 | Prisma for ordinary access/migrations, reviewed SQL escape hatch | Productivity with explicit lease-query exception |
| 004 | Auth.js + server owner authorization | Vendor-neutral auth layer; credential recovery remains decision |
| 005 | One `AiProvider`: deterministic mock + OpenAI | Mock parity and bounded provider coupling; no routing |
| 006 | Database-backed durable job records/leases | Survives requests; worker hosting required |
| 007 | Periodic polling before SSE/WebSockets | Reliable/simple; controlled query overhead |
| 008 | Immutable Brand Profile/content snapshots + current FK | Safe restore/provenance; storage growth |
| 009 | Semantic design tokens consumed by Tailwind | Design consistency; token integration in Phase 0 |
| 010 | Markdown/JSON/plain-text renderer family | Useful portable MVP; PDF/DOCX/ZIP excluded |
| 011 | Server Components by default, narrow client islands | Smaller client state; server/client boundary discipline |
| 012 | Light-mode MVP; dark tokens future-ready | Scope control |

Each row must become a separate ADR file or expanded section before acceptance. Infrastructure vendors stay unselected.

## Phase 1 accepted decisions

### ADR-002 — PostgreSQL authoritative store

**Status:** Accepted for the database technology; deployed provider remains unresolved.

- **Context:** Phase 1 requires relational ownership and revocable sessions.
- **Decision:** Use PostgreSQL 16 locally and in isolated CI service containers. Deployed infrastructure must provide a standard encrypted PostgreSQL connection compatible with `pg`; no managed vendor is selected.
- **Alternatives:** SQLite, hosted vendor-specific database, document database.
- **Consequences:** Local development requires PostgreSQL. Deployment remains portable across managed PostgreSQL providers.
- **Review trigger:** A selected deployment provider cannot meet connection, backup, regional, or cost requirements.

### ADR-003 — Prisma 7 and migration workflow

**Status:** Accepted.

- **Decision:** Use Prisma 7.9 with the `pg` driver adapter. Commit reviewed migrations; use `prisma migrate deploy` in CI/deployment and `prisma migrate dev` only during local schema development.
- **Consequences:** Prisma Client is generated into `src/generated/prisma`; application code uses repositories rather than route-level Prisma access.
- **Review trigger:** Driver incompatibility, unsupported PostgreSQL capability, or a demonstrated performance constraint.

### ADR-004 — Auth.js-compatible database sessions and credentials

**Status:** Accepted for Phase 1.

- **Decision:** Use Auth.js v5 with the Prisma adapter and database session strategy. Registration/sign-in use server actions, Zod validation, and Argon2id password hashing. Successful authentication creates an opaque, HttpOnly, SameSite=Lax Auth.js database session; protected routes validate it through `auth()`.
- **Alternatives:** Managed OAuth, passwordless email, JWT sessions.
- **Consequences:** Authentication is deterministic locally and in CI without an external provider. Password recovery is unavailable until an email delivery provider and abuse controls are approved.
- **Security:** Passwords are never stored or logged; only Argon2id hashes persist. Safe internal return paths are allowlisted to `/app`.
- **Review trigger:** External launch, managed identity selection, or password-recovery implementation.

### ADR-013 — Explicit synthetic development seed

**Status:** Accepted.

- **Decision:** Seed only when `SEED_DEMO_DATA=true` and never when `NODE_ENV=production`. Use fictional `.local` accounts and UrbanStride data.
- **Consequences:** CI and development have deterministic empty/returning states without production seed risk.
- **Review trigger:** A dedicated demo environment or fixture service is introduced.

## Phase 2 accepted decisions

### ADR-006 — Database-backed jobs with PostgreSQL leasing

**Status:** Accepted.

- **Decision:** Persist jobs and ordered steps in PostgreSQL. A separate Node.js worker leases one available job with `FOR UPDATE SKIP LOCKED`, a token, and an expiry. Attempts are bounded.
- **Consequence:** Work survives requests and restarts without a queue vendor; deployment needs an available worker runtime.
- **Review trigger:** Throughput or hosting evidence shows the database queue is insufficient.

### ADR-007 — Polling before real-time transport

**Status:** Accepted.

- **Decision:** Poll an authenticated, owner-scoped status endpoint while a job is non-terminal.
- **Consequence:** Recovery stays simple; polling frequency must remain bounded.
- **Review trigger:** Generation volume or UX justifies SSE.

### ADR-008 — Immutable Brand Profile versions

**Status:** Accepted.

- **Decision:** Generation, manual save, and restore create snapshots. The project current-version foreign key updates transactionally.
- **Consequence:** Prior work and provenance remain available; retention controls may be needed later.
- **Review trigger:** Storage growth or branching/diff requirements.

### ADR-014 — Deterministic Phase 2 mock provider

**Status:** Accepted.

- **Decision:** Use the provider-neutral contract with one local mock adapter and validate all output with the production schema.
- **Consequence:** The workflow runs without an AI key or network; it does not validate real-provider output quality.
- **Review trigger:** Real AI integration begins.

## Phase 3 accepted decisions

### ADR-015 — Canonical content item and immutable versions

**Status:** Accepted.

- **Decision:** One `ContentItem` identifies a logical output; immutable `ContentItemVersion` rows hold bounded structured snapshots.
- **Consequence:** Every future module shares save, regenerate, restore, provenance, and Library behavior.
- **Review trigger:** A module demonstrates a requirement that cannot be represented by the shared envelope.

### ADR-016 — Explicit content current-version pointer

**Status:** Accepted.

- **Decision:** Use a unique `ContentItem.currentVersionId` named relation. Lock the item and verify the expected pointer before atomically inserting and switching versions.
- **Consequence:** No mutable current flags or silent stale overwrites; initial creation briefly permits null inside one transaction.
- **Review trigger:** Multi-user merge or branching becomes approved scope.

### ADR-017 — Framework-neutral content type registry

**Status:** Accepted.

- **Decision:** Resolve module/type to a Zod schema, schema version, serializable editor definition, and text formatter without React imports.
- **Consequence:** Future types require explicit registration and cannot fall back to arbitrary JSON editing.
- **Review trigger:** Registry scale requires code splitting or generated definitions.

### ADR-018 — Internal foundation-copy proof before module breadth

**Status:** Accepted.

- **Decision:** `COPY / FOUNDATION_COPY` proves the shared platform but is always labelled as internal Phase 3 foundation content.
- **Consequence:** Architecture is validated without claiming the full Copy module exists.
- **Review trigger:** Phase 4 module delivery begins.

## Phase 4.1 accepted decisions

### ADR-019 — Website page identity

**Status:** Accepted.

- **Decision:** Model every Website page as `WEBSITE / WEBSITE_PAGE` with a stable `identityKey` unique inside its Project/module.
- **Consequence:** Pages reuse shared ownership, Library, versioning, editor, restore, and provenance behavior without a Website-specific content store.

### ADR-020 — Parent job with page child jobs

**Status:** Accepted.

- **Decision:** A Website module job fans out to one durable child job per selected page and aggregates to complete, partial, or failed.
- **Consequence:** Valid pages survive sibling failures and each page retains exact job provenance and independent bounded retry.

### ADR-021 — Full-snapshot section regeneration

**Status:** Accepted.

- **Decision:** Section regeneration validates and replaces one section but persists a complete immutable Website page snapshot.
- **Consequence:** The existing current-pointer/version-history model remains authoritative; no mutable section records are introduced.

## Phase 4.2 accepted decisions

### ADR-022 — Campaigns remain request-level context

**Status:** Accepted.

- **Decision:** Keep bounded campaign context in Social module settings, generation requests, and snapshots; do not add a Campaign table.
- **Consequence:** Coherent batches are supported without campaign lifecycle complexity.

### ADR-023 — Deterministic Social child jobs

**Status:** Accepted.

- **Decision:** One Social parent deterministically plans a bounded set and persists one child per item.
- **Consequence:** Items fail/retry independently while reusing Website leasing, aggregation, and polling.

### ADR-024 — Closed Social field-regeneration targets

**Status:** Accepted.

- **Decision:** Permit only `POST_BODY`, `CAROUSEL_CAPTION`, `STANDALONE_CAPTION`, and `HASHTAGS`; validate and persist a complete snapshot.
- **Consequence:** Clients cannot submit arbitrary JSON paths and immutable versions remain authoritative.

### ADR-025 — Normalized hashtag storage

**Status:** Accepted.

- **Decision:** Store hashtags without `#`, deduplicate case-insensitively, and add `#` only during copy formatting.
- **Consequence:** Validation and editing use one deterministic representation.

## Phase 4.3 accepted decisions

### ADR-026 — Ads campaign context remains request-level

**Status:** Accepted.

- **Decision:** Keep bounded campaign, offer and audience context in ProjectModule settings, job requests, and snapshots; do not add an advertising Campaign table.
- **Consequence:** Coherent asset batches are supported without spend, publishing, optimization, or external campaign lifecycle complexity.

### ADR-027 — Durable parent and child Ads jobs

**Status:** Accepted.

- **Decision:** One Ads parent deterministically plans compatible assets and persists one durable child per asset.
- **Consequence:** Assets fail and retry independently while preserving valid sibling outputs and exact provenance.

### ADR-028 — Editorial variants with stable IDs

**Status:** Accepted.

- **Decision:** Store A/B alternatives as ordered arrays with stable IDs inside one asset snapshot.
- **Consequence:** Comparison and targeted regeneration are deterministic; variants carry no ranking, result, or performance claim.

### ADR-029 — Closed Ads regeneration targets

**Status:** Accepted.

- **Decision:** Accept only registered whole-item, variant, prompt, and field targets, then validate and persist a complete immutable snapshot.
- **Consequence:** Clients cannot submit arbitrary JSON paths and failed/stale changes never mutate current content.

### ADR-030 — Prompt packs remain neutral text assets

**Status:** Accepted.

- **Decision:** Model image prompt packs as structured textual content items and never invoke an image provider in Phase 4.3.
- **Consequence:** Creative direction is reusable without storage, model parameters, rendered images, or provider coupling.

## Phase 4.4 accepted decisions

### ADR-031 — Concept-to-asset durable Video fan-out

**Status:** Accepted.

- **Decision:** One Video parent job plans a bounded number of concepts and creates one durable child for every concept/content-type pair.
- **Consequence:** Planning assets fail and retry independently while valid siblings, idempotency, provenance, leasing, and polling reuse the shared generation architecture.

### ADR-032 — Explicit scene and shot order with duration tolerance

**Status:** Accepted.

- **Decision:** Store stable IDs and unique explicit ordinals for scenes and shots. Require Video Script scene totals to stay within 70%–130% of target duration.
- **Consequence:** Reordering and targeted regeneration are deterministic. Duration remains planning guidance rather than a false playback prediction.

### ADR-033 — Closed Video regeneration targets

**Status:** Accepted.

- **Decision:** Accept only registered whole-item, scene, shot, and approved field targets, then validate and persist a complete immutable snapshot.
- **Consequence:** Clients cannot submit arbitrary JSON paths; stable target identity is preserved and invalid/stale work cannot mutate current content.

### ADR-034 — Planning-only media boundary

**Status:** Accepted.

- **Decision:** Treat scripts, shot lists, voice-over copy, captions, and production briefs as structured text content. Do not add media upload, playback, rendering, editing, publishing, TTS, or platform APIs.
- **Consequence:** Phase 4.4 remains feasible for one developer and adds no storage, media-processing, external-provider, or publishing security surface.

## Phase 4.5 accepted decisions

### ADR-035 — General Copy reuses shared Content Items

**Status:** Accepted.

- **Decision:** Represent every General Copy deliverable as a registered `COPY` Content Item with an immutable full-snapshot version and explicit current pointer.
- **Consequence:** All Copy types share ownership, Library, editing, provenance, restore, and conflict behavior; no parallel document store or migration is introduced.

### ADR-036 — Durable parent and child Copy jobs

**Status:** Accepted.

- **Decision:** One bounded Copy parent job deterministically plans a pack and creates one durable, idempotent child job per asset.
- **Consequence:** Assets fail and retry independently; valid siblings, exact Brand Profile provenance, worker recovery, and polling reuse the established architecture.

### ADR-037 — Closed Copy section and field regeneration

**Status:** Accepted.

- **Decision:** Allow section regeneration only for registered section-based types and field regeneration only for the documented target enum. Persist a complete validated snapshot for each successful operation.
- **Consequence:** Clients cannot address arbitrary JSON paths, stable section identity survives regeneration, and invalid/stale work never mutates current content.

### ADR-038 — Editorial-only external boundary

**Status:** Accepted.

- **Decision:** Treat email, editorial, product, company, and sales outputs as reviewable text assets. Do not send, publish, fetch URLs, scrape sources, call SEO APIs, or integrate CRM/CMS/commerce systems.
- **Consequence:** Phase 4.5 adds no external-content, credential, delivery, or SSRF surface and remains feasible for a solo developer.

## Phase 4.6 accepted decisions

### ADR-039 — Calendar as a shared versioned Content Item

**Status:** Accepted.

- **Decision:** Register Calendar outputs in the shared Content Item registry and persist complete immutable snapshots with an explicit current-version pointer.
- **Consequence:** Calendar inherits ownership, editing, conflicts, restore, Library, and provenance without a parallel Calendar-entry database model.

### ADR-040 — Exact source-version capture

**Status:** Accepted.

- **Decision:** A linked Calendar entry captures the owned Content Item ID, exact current version ID, safe title/type metadata, mock state, and Brand Profile provenance when planning occurs.
- **Consequence:** Later source edits never silently rewrite an existing calendar; refresh is an explicit versioned operation.

### ADR-041 — Weekly durable fan-out

**Status:** Accepted.

- **Decision:** One Calendar parent job creates bounded, idempotent weekly child jobs through the existing database lease worker.
- **Consequence:** Valid weeks survive a sibling failure, failed periods can retry independently, and the module needs no new queue or polling system.

### ADR-042 — Calendar dates plus IANA timezone

**Status:** Accepted.

- **Decision:** Store planning dates, optional local times, and a valid IANA timezone in snapshots. Do not represent them as guaranteed provider delivery instants.
- **Consequence:** The MVP is clear across locales and DST boundaries without claiming external scheduling precision.

### ADR-043 — Planning-only publication boundary

**Status:** Accepted.

- **Decision:** Calendar statuses are manual editorial metadata. Do not call social, email, CMS, advertising, or scheduling providers.
- **Consequence:** `COMPLETED_EXTERNALLY` is a user record only and the phase adds no provider credentials, delivery claims, or external side effects.

## Phase 5 accepted decisions

### ADR-044 — OpenAI-first provider-neutral structured generation

**Status:** Accepted.

- **Decision:** Use OpenAI as the first real provider through a provider-neutral adapter and registry. Use the Responses API with strict Zod structured outputs, no tools, and application-controlled identifiers.
- **Consequence:** Modules share one validated contract and can change provider later without moving provider code into UI or domain persistence.

### ADR-045 — Immutable prompt registry and server model tiers

**Status:** Accepted.

- **Decision:** Address prompts by immutable key/version and select standard, premium, or repair models through server configuration; capture exact context and policy metadata on each durable job.
- **Consequence:** Generation is reproducible and auditable without exposing arbitrary model selection to clients.

### ADR-046 — One structural repair and classified bounded retries

**Status:** Accepted.

- **Decision:** Permit at most one schema-only repair after structural validation failure. Retry only classified transient transport, timeout, rate-limit, and provider-server failures within job attempt limits.
- **Consequence:** Repair cannot become an uncontrolled paid loop or invent missing business facts; current content remains unchanged after terminal failure.

### ADR-047 — Per-attempt usage and serialized quota reservations

**Status:** Accepted.

- **Decision:** Persist normalized real-provider usage per attempt and reserve expected tokens in a serializable job-idempotent transaction before execution. Reconcile or release after execution.
- **Consequence:** Concurrent jobs cannot intentionally bypass project/account limits; mock generation remains free of real quota accounting.

### ADR-048 — Effective-dated pricing and content-free telemetry

**Status:** Accepted.

- **Decision:** Calculate optional cost from an effective-dated integer minor-unit price registry. Never treat unknown cost as zero and never log raw prompts, outputs, secrets, or request IDs.
- **Consequence:** Operational accounting can evolve without rewriting usage history while customer content stays outside telemetry.

### ADR-049 — Deterministic fake provider in CI, mock retained

**Status:** Accepted.

- **Decision:** Keep deterministic mock generation as a product/development mode and use a fake OpenAI transport for real-path automated tests. Never make live provider calls in CI.
- **Consequence:** Provider, worker, quota, repair, and provenance behavior remain deterministic and secret-free.

## Phase 6 accepted decisions

### ADR-050 — Explicit rollout state and independent server flags

**Status:** Accepted.

- **Decision:** Model private, invite-only, public, and maintenance rollout states; independently gate registration, exports, project packages, and real AI on the server.
- **Consequence:** Launch can progress gradually without treating UI hiding as authorization.

### ADR-051 — Digest-only single-use password reset

**Status:** Accepted.

- **Decision:** Generate random reset tokens, store only SHA-256 digests, expire after 30 minutes, consume transactionally, and invalidate all sessions after reset.
- **Consequence:** Database disclosure does not reveal usable reset links; password recovery requires a production email provider and sender-domain controls.

### ADR-052 — Bounded database-backed exports

**Status:** Accepted.

- **Decision:** Render small current/selected immutable versions synchronously and persist expiring export bytes in PostgreSQL. Support TXT, Markdown, JSON, and Calendar CSV; gate the JSON project package separately.
- **Consequence:** MVP export needs no storage/queue vendor, but large ZIP/PDF/DOCX archives and long retention remain excluded.

### ADR-053 — Policy plans without billing

**Status:** Accepted.

- **Decision:** Represent `FREE` and `INTERNAL` as server-side entitlement policies and show truthful usage. Do not infer billing, subscriptions, checkout, or paid entitlement.
- **Consequence:** Limits are enforceable before a commercial billing model is selected.

### ADR-054 — Separate health, worker, and maintenance processes

**Status:** Accepted.

- **Decision:** Keep liveness dependency-free, make readiness verify configuration/database/migrations, run generation in a long-lived worker, and run retention cleanup as a bounded scheduled command.
- **Consequence:** Deployment contracts are explicit and do not pretend request functions are durable queues or schedulers.

## Phase 21 accepted decisions

### ADR-059 — Shared application, isolated marketing layer

**Status:** Accepted.

- **Decision:** Build the marketing website in the existing Next.js application with dedicated marketing components, semantic CSS variables and repository content. Do not create a second deployment or alter authenticated product styling.
- **Consequence:** Configuration, security headers and release workflow stay unified while the public experience can evolve independently.

### ADR-060 — Flow Mark and marketing-specific semantic tokens

**Status:** Accepted.

- **Decision:** Use the continuous-path Flow Mark and dark-led marketing tokens scoped under `.marketing-site`. Keep existing application tokens authoritative inside the authenticated product.
- **Consequence:** The public identity becomes distinctive without forcing a disruptive product redesign.

### ADR-061 — CSS-first purposeful motion

**Status:** Accepted.

- **Decision:** Implement the initial Content Constellation and transition system with CSS and semantic HTML. Do not add an animation library before interaction complexity justifies it.
- **Consequence:** JavaScript stays bounded, reduced-motion support is direct, and authentic product clips can replace prototypes later.

### ADR-062 — Poster-first deferred media

**Status:** Accepted.

- **Decision:** Ship SVG/HTML product-native visuals and an explicit capture backlog. Future video must use posters, WebM/MP4 fallbacks, muted inline playback and intersection-based loading.
- **Consequence:** The initial site makes no fabricated product-media claims and does not front-load unused media.

### ADR-063 — Repository-controlled marketing content

**Status:** Accepted.

- **Decision:** Keep initial repeated content in typed repository objects and page modules. Defer a CMS until editorial cadence, ownership and workflow require it.
- **Consequence:** No paid CMS or runtime dependency is introduced; a future adapter can preserve page contracts.

### ADR-064 — Analytics disabled behind future consent configuration

**Status:** Accepted.

- **Decision:** Document privacy-safe marketing event names but activate no analytics provider. Never send form values, generated content, credentials or authenticated identifiers.
- **Consequence:** The site adds no tracking or consent burden before a provider and legal basis are approved.

## Phase 22 accepted decisions

### ADR-065 — Guarded synthetic capture fixture

**Status:** Accepted.

- **Decision:** Use a deterministic local/test-only Northstar Roasters fixture with normal authentication, mock AI, mock email and no analytics.
- **Consequence:** Authentic product capture is reproducible without customer data or a provider bypass.

### ADR-066 — Poster-first typed product media

**Status:** Accepted.

- **Decision:** Register media states explicitly and render authentic posters until real WebM/MP4 files exist.
- **Consequence:** Missing or unapproved video cannot create a broken frame or an exaggerated production claim.

### ADR-067 — Explicit database environment marker

**Status:** Accepted.

- **Decision:** Pair deployed `APP_ENV` with `DATABASE_ENVIRONMENT` and fail validation on staging/production mismatch.
- **Consequence:** A staging service cannot silently accept a database explicitly marked production, independent of hostname naming.

### ADR-068 — Legal source package without approval claims

**Status:** Accepted.

- **Decision:** Maintain factual inventories and `[LEGAL REVIEW REQUIRED]` decisions internally while public pages remain restrained.
- **Consequence:** External counsel receives an implementation-based package without presenting engineering drafts as legal advice.

## AI Gateway proposed decisions (2026-11-13)

Contexto comum: [Estado real do projeto](../audits/2026-11-13-handover-audit.md) e [arquitetura do AI Gateway](46-ai-gateway-architecture.md). Todas estão **Proposed** e só passam a **Accepted** depois de aprovadas pelo responsável do produto.

### ADR-069 — AI Gateway como porta interna, com o Nodera como backend opcional

**Status:** Proposed.

- **Context:** O executor fixa o OpenAI no código. O Nodera já implementa um AI Gateway (registry, router determinístico, privacidade, Ollama/Anthropic/OpenAI) e prevê o Web Content Flow como consumidor, mas só oferece chat em texto livre e não está validado em staging.
- **Decision:** Criar no Web Content Flow uma porta `AiGateway` com router e políticas próprias e adapters `mock`, `openai-compatible`, `ollama` e `nodera`. Não criar um serviço separado. O modo Nodera delega routing e fallback no profile do Nodera; o Web Content Flow mantém sempre a validação zod e a provenance.
- **Alternatives:** (a) serviço gateway novo e separado: duplica o Nodera e acrescenta outro processo para operar; (b) depender só do Nodera: deixa de funcionar local-first e fica bloqueado pela falta de output estruturado no Nodera; (c) manter o OpenAI fixo: não cumpre os requisitos.
- **Consequences:** Funciona sem o Nodera e converge com ele. Os contratos (`modelRef` `"<runtime>/<model>"`, níveis de privacidade) seguem o formato do Nodera para reduzir o custo de migração.
- **Migration considerations:** Refatoração sem mudança de comportamento (Fase B). Migrations só aditivas.
- **Solo-developer impact:** Baixo. O código continua no mesmo processo Node e não há serviço novo.
- **Review trigger:** O Nodera suportar output estruturado e embeddings, ou houver mais de dois consumidores a precisar de routing partilhado.

### ADR-070 — Identidade do provider em texto, com o enum mantido por compatibilidade

**Status:** Accepted (2026-11-14, product owner) — com o valor `LOCAL` em vez de `GATEWAY`.

- **Decision:** As colunas `runtimeKey`, `modelRef`, `providerKind`, `policyKey`, `policyVersion`, `fallbackUsed` e `structuredMode` (B-05) guardam a identidade exata do runtime e do modelo em `GenerationJob` e `GenerationUsage`. O enum `GenerationProvider` ganha **um** valor, `LOCAL`, para toda a geração que corre fora da cloud (Ollama, servidores OpenAI-compatible): `MOCK | OPENAI | LOCAL`. A migration é `20261114210000_local_generation_provider`.
- **Alternatives:** Um valor por runtime: obriga a uma migration por runtime. Um valor genérico `GATEWAY`: perde a distinção, útil para custo e uso, entre cloud e local.
- **Consequences:** Novos runtimes locais não precisam de mais migrations, porque a identidade fica nas colunas de rota. O custo de `LOCAL` é 0 (corre no hardware do utilizador). Os dados existentes continuam válidos.
- **Migration considerations:** `ALTER TYPE … ADD VALUE` não se desfaz: o PostgreSQL não remove valores de um enum. É aditiva e foi aprovada explicitamente. As colunas de rota são anuláveis.

### ADR-071 — Model Registry e políticas por tarefa como configuração versionada no repositório

**Status:** Proposed.

- **Decision:** O Model Registry e as `TaskPolicy` são módulos TypeScript validados com zod, versionados e revistos em PR. Cada tarefa do registo de prompts tem uma política. A política "default" reproduz o comportamento atual.
- **Alternatives:** Tabelas na base de dados com UI de administração. Ficam para quando houver necessidade operacional de mudar sem deploy.
- **Consequences:** Cada mudança de modelo fica revista, testada e rastreável na provenance (`policyKey@version`).

### ADR-072 — Output estruturado em vários runtimes, com o zod como autoridade

**Status:** Proposed.

- **Decision:** Cada modelo declara um `structuredMode` (`native_schema`, `json_mode` ou `prompted`). O adapter usa o mecanismo nativo quando o runtime o tem (OpenAI json_schema, `format` do Ollama, `response_format` do llama.cpp ou vLLM). O zod valida sempre, e a reparação `STRUCTURE_ONCE` mantém-se.
- **Consequences:** Modelos locais pequenos podem falhar mais vezes. A suite de avaliação (ADR-077) decide se um modelo pode ser usado numa tarefa.

### ADR-073 — Fallback externo opcional e privacidade aplicada pelo router

**Status:** Proposed.

- **Decision:** `externalFallback.allowed` é `false` por omissão. Usar um modelo cloud como fallback exige uma política que o permita **e** consentimento explícito ao nível do projeto ou conta. A privacidade `restricted` nunca chega a um runtime cloud, e isso é imposto no router, não por quem chama. Cada fallback fica na provenance (`fallbackUsed`).
- **Consequences:** Uma instalação 100 % local funciona sem chaves de cloud. Quando não há modelo disponível, a falha é explícita e pode ser repetida.

### ADR-074 — RAG em PostgreSQL com pgvector e âmbito obrigatório por cliente

**Status:** Proposed — só depois de os requisitos serem validados (Fase E).

- **Decision:** `KnowledgeSource`, `KnowledgeChunk` e `KnowledgeEmbedding` (com `modelRef` e dimensão) na mesma base. A pesquisa existe só através de um repositório que exige `userId` e `projectId`. O RLS fica como segunda camada. A ingestão é feita como job no worker que já existe.
- **Alternatives:** Base vetorial dedicada (Qdrant, Weaviate): mais um serviço para operar, sem necessidade comprovada.
- **Consequences:** A extensão `pgvector` tem de estar disponível no PostgreSQL gerido escolhido (D-1).

### ADR-075 — Observabilidade de IA sem conteúdo

**Status:** Proposed.

- **Decision:** Colunas aditivas em `GenerationUsage` (runtime, tipo de provider, modelRef, política, latência, fallback, outcome) e eventos JSON estruturados sem prompt nem resposta. Preços no registry. `AI_MAX_CONCURRENT_REQUESTS` passa a ser aplicada por runtime. As variáveis de ambiente que hoje não são lidas passam a ter efeito, ou são removidas.

### ADR-076 — API versionada para consumidores do ecossistema (Kiko)

**Status:** Proposed — adiado até à decisão D-6.

- **Decision:** `/api/v1/` contract-first (OpenAPI no repositório), com tokens de serviço com âmbito por conta, a reutilizar os serviços e jobs que já existem. Alterações incompatíveis só numa versão `v2`.

### ADR-077 — Validação de hardware e avaliação antes de qualquer modelo local

**Status:** Proposed.

- **Decision:** Nenhum modelo local fica `active` sem passar a suite de avaliação da tarefa no hardware alvo, com resultados no registry (`evaluation`). Não há treino nem fine-tuning nesta fase, e nenhum runtime é instalado sem a decisão D-5.

### ADR-078 — Transactional email through the domain's SMTP host

**Status:** Accepted on 2026-11-13 by the product owner (D-3).

- **Context:** The codebase only supported Resend (never configured). The domain already has a mail host (`mail.webcontentflow.com`) that is listed in SPF and publishes a DKIM key (selector `default`); it accepts submission on 587 (STARTTLS) and 465 with a valid certificate for `*.webcontentflow.com`. No DMARC record exists yet.
- **Decision:** Add `EMAIL_PROVIDER=SMTP` (nodemailer). Port 587 with mandatory STARTTLS (`requireTLS`) and TLS ≥ 1.2; credentials only in the deployment secret store. Deterministic `Message-ID` per correlation id so a retried send is recognisable as one message. Errors are classified (auth/TLS/config → not retryable; 4xx and connection failures → retryable; 5xx → rejected). Resend stays supported.
- **Alternatives:** Resend (new vendor account and DNS records), Postmark, Amazon SES, Brevo.
- **Consequences:** No extra vendor or data processor. Deliverability depends on the hosting provider's reputation and limits; bounces are not reported back to the app. A DMARC record should be added before the beta.
- **Review trigger:** delivery failures, sending-volume limits, or the need for bounce/complaint webhooks.

### ADR-079 — Three editions; this Mac tests the macOS edition

**Status:** Accepted on 2026-11-14 by the product owner (D-5).

- **Context:** Phase C needed a target hardware decision before evaluating local models.
- **Decision:** The product will ship as a **web edition** and as **desktop software for Windows and for macOS**. The product owner's Apple M4 Mac (32 GB unified memory) is the **test machine for the macOS edition**: local runtimes (Ollama, MLX) and model evaluations for that edition run there. It is not production hardware.
- **Consequences:** Evaluation reports from this Mac are evidence for the macOS edition only. Customer Macs may have less memory, so evaluations include a smaller model to set the minimum supported specification. The Windows edition needs its own test machine before Windows evaluations. The web edition's model hardware (cloud, Hetzner/Nodera) remains open; a model becomes `active` for an edition only after passing evaluation on that edition's hardware (ADR-077).
- **Out of scope here:** the desktop packaging technology (e.g. Tauri/Electron) is a separate, later decision.


### ADR-080 — Contratos partilhados dos Studios: AssetRef e Job

**Status:** Accepted (2026-12-19). O dono aprovou a D-2 do [61](61-master-execution-plan.md#7-decisões-pedidas-ao-dono). A persistência está na migration `20261219100000_studio_persistence`. O `Job` persistido continua por fazer (fase 04).

- **Context:** o plano de 40 fases (doc 61) põe vários Studios (Cinema, Website e, mais tarde, Design) a partilhar a biblioteca e a fila. Hoje o `Asset` não tem revisões. O texto e o vídeo usam duas tabelas de tarefas com ciclos de estado diferentes (`GenerationJob` e `VideoRender`).
- **Decision:**
  - **`AssetRef`:** os Studios referem ativos por `AssetRef(tenantId, assetId, revision, sha256)`, imutável. O acesso é verificado em cada leitura.
  - **Documentos:** cada documento Studio tem um manifesto que fixa cada ID local numa revisão.
  - **`Job`:** as tarefas criativas seguem o contrato `Job(tenantId, projectId, kind, inputRevision, idempotencyKey, status, outputs)`, com o ciclo QUEUED → RUNNING → SUCCEEDED | FAILED | CANCELLED. Só os resultados de SUCCEEDED se publicam.
  - **`tenantId`:** é a conta dona (`User`). O `Client` continua a ser um agrupamento de projetos.
  - **Tipos:** estão em `src/domain/studio-contracts/`.
- **Consequences:**
  - **Revisões de ativos:** a persistência exige uma migration aditiva, por exemplo uma tabela `AssetRevision` com a revisão 1 criada a partir de cada `Asset` existente, sem alterar dados.
  - **Filas:** o `VideoRender` converge no contrato antes de a fase 04 fechar.
- **Alternatives:**
  - versionar o ficheiro dentro do próprio `Asset`, o que perde a imutabilidade;
  - criar uma fila nova à parte, o que dá três ciclos de estado.
- **Review trigger:** o primeiro Studio que precise de partilhar um ativo com outro, ou a fase 08 antiga (multiutilizador).

### ADR-081 — Website Studio substitui o adiamento do Experience Studio

**Status:** Proposed (2026-12-15). Aguarda a decisão D-1 do [61](61-master-execution-plan.md#7-decisões-pedidas-ao-dono).

- **Context:** desde 2026-11-14 o Experience Studio estava "preparado na arquitetura, mas não implementado" (doc 49). O plano novo da PIXART põe o editor visual (WS-A3) e as experiências premium na etapa VI (fases 30 e 31).
- **Decision:** o Website Studio (doc [63](63-website-studio-architecture.md)) é o sucessor do Experience Studio. A ordem é esta:
  1. Esquema WS-A1, já feito, sem interface.
  2. Persistência (D-2).
  3. WS-A2.
  4. Só depois o editor.

  O módulo Website atual não muda.
- **Consequences:** a regra "não implementar já o Experience Studio" mantém-se até o dono aceitar este ADR.
- **Review trigger:** a aceitação da D-1.
