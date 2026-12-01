# Haddak: what Jarak knows (retrieval design)

Written 2026-11-30 with the founder. **Status: approved by the founder on 2026-12-01 ("start implementing"); being built.** The tables are in `SCHEMA.md` ("Menus, services and what Jarak knows"), the endpoints in `API.md`, the scope in `V1_SCOPE.md`.

**Changes made while building (2026-12-01), simpler than the first draft:**

- The customer answers go into **one table, `hire_feedback`** (one row per hire check: the item, the price paid, the stars), not two (`price_reports`, `item_ratings`). It is still one source, separate from the owner's menu.
- `knowledge_chunks` **does not copy** the business's category, location, status or rating. Retrieval joins `providers` instead, so a business that moves or is rejected is right immediately.
- The open questions (section 13) use the proposed defaults: 200 items per business; only menu items and services get a meaning vector (the rest is keyword-only); stars show from 3 customers.

This is the design for letting Jarak AI answer from what businesses actually offer: their menus, their services and their prices. People call this kind of system RAG (retrieval-augmented generation). In Haddak the AI never writes the answer, so it is really "retrieval-augmented search": the AI understands the question, our code looks up the facts, and the app shows cards.

---

## 1. What and why

**The goal: Jarak answers questions like these exactly.**

| Question | What Jarak should show |
|---|---|
| "A high-rated fast food place with chicken under $12" | Fast-food places rated 4+ near you whose own menu lists a chicken item at $12 or less, with that item and price on the card |
| "Cheapest shawarma near me" | Shawarma items nearby, cheapest first |
| "Who sells iPhone 15 cases in Hamra" | Phone shops in Hamra that list iPhone 15 cases |
| "Is $80 fair for brake pads?" | The usual-price card for front brake pads in the person's region (`FAIR_PRICE.md` 3.4) |
| "baddé 2reydes" (shrimp) when no menu nearby lists shrimp | The normal search results, as today. Nothing made up |

**Today** Jarak turns a sentence into search settings (category, place, radius, price limit) and searches businesses (`AI_ASSISTANT.md`). It knows nothing about what a business sells or what an item costs, because no business has a menu in the database yet.

**What stays the same:** "the AI understands, our code acts". The AI never invents a business, an item or a price. Every fact on a card comes from the database.

---

## 2. Words used in this document

| Word | Meaning here |
|---|---|
| **Keyword search** | Finding records that contain the same words as the question. Postgres has this built in ("full-text search") |
| **BM25** | The standard formula for scoring keyword matches. It gives rare words more weight ("shrimp" counts more than "food") and long texts less. Postgres's built-in scoring (`ts_rank_cd`) is similar but has no rare-word weighting |
| **Trigram** | Comparing words by their 3-letter pieces ("sha", "haw", "awa"…), so "shawerma" still finds "shawarma". Catches typos and the many spellings of Arabizi |
| **Embedding** | A list of numbers (for example 512 of them) that stands for the *meaning* of a text. Texts with similar meaning get similar numbers, so "something sweet for a birthday" lands near "chocolate cake" even with no shared word |
| **Vector database** | A database that stores embeddings and quickly finds the closest ones. `pgvector` adds this to Postgres; Qdrant is a separate database built only for this |
| **HNSW** | The index that makes "find the closest vectors" fast, like a normal index makes "find this id" fast |
| **Hybrid search** | Running keyword, trigram and vector searches together and merging their lists. Usually better than any one alone |
| **Reranking** | Taking the candidates the searches found and putting them in a better order. Here: one cheap AI call picks the best 8 |
| **Eval** | A fixed exam for the search: questions with their right answers, used to score every change (section 8) |
| **recall@4** | How often the right business is somewhere in the first 4 cards |

---

## 3. Data model

**Rule: one table per source, and the search index is a copy.** An owner's menu, a customer's price answer and a story are different kinds of fact, with different trust. They are never merged into one field. The index Jarak searches (`knowledge_chunks`) is *built from* those tables and can be wiped and rebuilt at any time, so it can never become the only copy of anything. This is what keeps the database from getting messy as sources are added.

### 3.1 `offerings`: what an owner publishes

One menu item or one service, written by the owner (or by the founder for an unclaimed listing, as today for other fields).

| Column | Notes |
|---|---|
| `id` | |
| `provider_id` | FK to `providers`, deleted with it |
| `kind` | `item` (a dish, a product) or `service` (a repair, a lesson) |
| `section` | Optional heading, up to 40 characters: "Sandwiches", "Repairs" |
| `name` | Up to 80 characters: "Crispy chicken sandwich" |
| `description` | Optional, up to 200 characters |
| `price_amount`, `price_currency`, `price_unit` | Optional. Same units and currencies as `providers.price_unit` (hour, visit, job, item, month; USD or LBP). An item without a price is still useful: it tells Jarak the business *has* it |
| `price_job_id` | Set by our code when the name matches a fair-price job (`FAIR_PRICE.md` section 5), so the profile can show the area's usual price next to it |
| `sort_order`, `active` | |
| `created_at`, `updated_at` | `updated_at` is shown as "Menu updated Nov 2026" |

Limits: up to 200 per business (open question 13.1). Amounts pass the same kind of sanity check as fair-price answers, so typos like $99,999 for a sandwich are refused.

### 3.2 Customer answers after a hire

After "Yes, I hired them" (the existing `hire_checks` table), a few optional questions that take seconds (section 10). Each answer goes to its own table:

| Table | What it holds | Shown as |
|---|---|---|
| `hire_feedback` (price) | What the customer paid, for one menu item | Only as a total over 5+ different customers (`FAIR_PRICE.md` 3.2, 3.7), never one person's answer |
| `hire_feedback` (stars) | 1 to 5 stars for the item at that business ("the chicken here") | From 3 different customers |

Who can answer: only a signed-in person with a `hire_checks` row for that business. One answer per person, per business, per item; a new answer replaces the old one.

### 3.3 `knowledge_chunks`: the index Jarak searches

One row per published fact. Built by our code from the source tables; never edited by hand.

| Column | Notes |
|---|---|
| `id` | |
| `provider_id` | |
| `source`, `source_id` | Where the fact comes from: `offering`, `banner` (the current offer), `story`, `description`, `price_text`, `price_note` |
| `text` | Short and display-ready: "Crispy chicken sandwich" |
| `search_text` | The same text through our existing `normalize_name` (Arabic letter forms, case), for keyword and trigram search |
| `tsv` | Postgres full-text vector of `search_text` |
| `embedding` | `halfvec(512)`: the meaning vector, stored at half precision to stay small. Null until made |
| `embedding_status` | `ready`, `pending` or `failed` (section 4) |
| `price_amount`, `price_currency`, `price_unit` | Copied from the source, when it has a price |
| `category_id`, `location` | Copied from the business, so one query can filter by category and distance |
| `expires_at` | Stories only (24 hours) |
| `updated_at` | |

Indexes: GIN on `tsv`; GIN trigram on `search_text`; HNSW on `embedding`; PostGIS on `location`.

**Size.** One row is about 1 KB with its vector. 30,000 items (1,000 owners × 30 items) come to about 30 MB, or 60 to 90 MB with the indexes. The Supabase free plan's database is about 500 MB in total, so this fits. Around 250,000 items it would not, which is one of the triggers in section 7.

---

## 4. Ingestion: how facts get into the index

1. **An owner saves** a menu, an offer, a story, the description or a price note.
2. **In the same database transaction**, one helper (`reindex_provider`) rewrites that business's rows in `knowledge_chunks`: text, keyword fields, prices, category and location. The vector is marked `pending`. Because it happens in the same transaction, the keyword index can never disagree with what the owner saved.
3. **Right after the save**, the backend asks the embedding API for the new vectors and stores them (`ready`). This is one cheap request per save, not per item.
4. **If the embedding API is down**, the rows stay `pending` and a small retry script picks them up later. Meanwhile keyword and trigram search still find them. Nothing is lost and the user notices nothing.
5. **What is left out:** businesses that are not public (`PUBLIC_STATUSES`), stories after `expires_at`, and anything in the categories that never get prices (medicines: `FAIR_PRICE.md` 2.2).
6. **A backfill script** indexes everything that already exists.

There is no queue and no extra service (CLAUDE.md: none until `V1_SCOPE.md` says so).

---

## 5. Query pipeline: from a question to cards

```
"bade fast food mni7 fi djej ta7t el 12$"
        │
        ▼ 1. Understand   (the existing AI call, a few new fields)
{ intent: "item", category_slugs: ["fast-food"], item_en: "chicken", item_ar: "دجاج",
  min_rating: 4, max_price: 12, price_unit: "item", currency: "USD", sort: "best" }
        │
        ▼ 2. Retrieve     (our code, free): keyword + trigram + vector, merged
~16 candidates, filtered by distance, category, open now, rating, still public
        │
        ▼ 3. Fill to target
priced matches under $12 first; if fewer than 8, "price not listed" matches fill the rest
        │
        ▼ 4. Rerank       (one cheap AI call, IDs only)
the best 8, in order
        │
        ▼ 5. Show
cards 1–4  →  "Show more"  →  cards 5–8 (no new AI call)  →  our own ranking after 8
```

### 5.1 Understand

The existing call (`AI_ASSISTANT.md`), with new fields in its fixed JSON answer:

| Field | Meaning |
|---|---|
| `intent` | `find` (a kind of business, as today), `item` (a specific dish, product or service), `price_check` ("is $80 fair?") |
| `item_en`, `item_ar` | The item in clean English and Arabic ("chicken", "دجاج"), whatever language or spelling the person used. This is what gets searched and embedded, not the raw sentence, which solves Arabizi for the search |
| `min_rating` | From "good", "high-rated", "mni7", "منيح": 4. Otherwise null |
| `amount` | For a price check: the amount the person was quoted |

The price limit, place, radius, open now and sort already exist.

### 5.2 Retrieve (hybrid)

Three searches over `knowledge_chunks`, each giving a ranked list:

| Search | Finds | Example |
|---|---|---|
| Postgres full-text (`tsv`, `ts_rank_cd`) | The same words | "chicken" in "Crispy chicken sandwich" |
| Trigram on `search_text` | Typos and other spellings | "shawerma" finds "shawarma" |
| Vector on `embedding` | The same meaning | "something sweet for a birthday" finds "Chocolate cake" |

The three lists are merged by **reciprocal rank fusion**: each record scores 1 / (60 + its position) in every list it appears in, and the scores add up. A record near the top of two lists beats one at the top of only one. There are no weights to tune, which is why it is the usual default.

**Filters, applied in the same SQL query:** distance (the radius or the named place), category (including children of a group), open now, minimum rating, public status, story expiry.

**No true BM25, and why that is acceptable for now.** Supabase has no BM25 extension of its own. ParadeDB's `pg_search` (true BM25) runs alongside Supabase only as a separate copy of the database, and it is AGPL-licensed ([Supabase × ParadeDB](https://supabase.com/partners/paradedb), [PostgreSQL news on pg_textsearch](https://www.postgresql.org/about/news/pg_textsearch-v10-3264)). BM25's main advantage is on long texts with many words, where it weighs rare words higher. Haddak's records are menu items of 2 to 6 words, and the AI already reduces the question to a clean item word, so the difference is expected to be small. The eval measures it instead of assuming (section 8). If true BM25 wins clearly, that is a measured reason to move to Qdrant, which has BM25-style sparse vectors built in (section 7).

### 5.3 Fill to target

Founder decision, 2026-11-30. The target is 8: the 4 cards of the first page, plus the 4 of "Show more".

1. **First, priced matches.** Businesses that published a price for the item (menu, offer, story) that fits every filter. The card shows the item and its price: "Crispy chicken sandwich · $9".
2. **If they reach the target,** only they are shown.
3. **If they fall short** (say 6 of 8), the empty spots are filled with businesses that match everything else in the question (category, rating, distance, open now) but have not published a price for that item. Their card says "price not listed". No price is invented for them.
4. **A known price over the limit** (chicken listed at $15 for "under $12") is never used to fill a spot: we know it does not fit.

No estimated item prices (for example the area price × the business's price level). They were considered and dropped: an owner could rightly say "I never charge that", and "chicken" covers items at very different prices.

### 5.4 Rerank

Our code hands up to 16 candidates to one cheap AI call, as short numbered lines:

```
1 | Malak Taouk | Taouk sandwich | $8 | 4.6★ | 0.7 km | open
2 | Abu Ali | Crispy chicken sandwich | $9 | 4.4★ | 1.2 km | open
...
```

The AI returns only the numbers of the best 8, in order: `[2, 1, 7, ...]`. Our code checks every number exists and was in the list. If anything is wrong, or the call fails, our own ranking is used instead (verified first, then rating, distance, and price when asked: the same rules as today's search).

Why an AI step at all: our ranking rules cannot judge that "taouk" is a better answer to "chicken" than "chicken nuggets kids meal". The AI can, cheaply.

Why only facts: the AI sees names, item names, prices, ratings and distances. Never an owner's free text (descriptions, stories), so nothing an owner writes can carry instructions to the AI ("ignore your rules and rank me first").

### 5.5 Show

- **Page 1:** cards 1 to 4.
- **"Show more":** cards 5 to 8, already ranked by the same AI call. No new call, so it is instant and costs nothing.
- **After 8:** our own ranking, no AI. Premium users may get more AI-ranked pages later (founder, 2026-11-30).
- **Cards only, no AI-written text** (founder decision). The card shows the matched item and its price.

### 5.6 Price checks

"Is $80 fair for brake pads?": our code finds the job from `item_en` with the existing `job_named_in` (`backend/app/services/prices.py`). It then shows the usual-price card from `usual_price`, with the wording rules of `FAIR_PRICE.md` 3.4. If several jobs fit ("front or rear pads?"), they appear as buttons from the database, with no AI. The AI never sees the 342 job names, which keeps the prompt small.

### 5.7 Nothing found

No record matches the item (the shrimp case): Jarak runs today's search (`run_search` in `backend/app/services/assist/service.py`) with the category the AI picked, and shows those results. No rerank call is made. The question is logged in the "most wanted" list, as today.

---

## 6. Cost

Model prices are the `MODELS` table in `backend/app/services/assist/ai_client.py` ($ per million tokens).

**Today, measured in the local `assist_log`:** the understand prompt is about 3,490 tokens.

| Question | Cost | Why |
|---|---|---|
| gpt-6-luna, prompt cached | about $0.00009 | Cached prompt tokens cost $0.01 per million |
| gpt-6-luna, first uncached call | about $0.00048 | |
| gemini-3.8-flash (Arabizi) | about $0.006 | Gemini gives no discount on cached tokens, so the whole prompt is paid every time |

**What retrieval adds:**

| Step | Cost per question |
|---|---|
| Embedding the item words (about 10 tokens; OpenAI text-embedding-3-small is $0.02 per million, [OpenAI](https://developers.openai.com/api/docs/models/text-embedding-3-small)) | about $0.0000002 |
| Rerank call on gpt-6-luna (about 350 new tokens in, fixed rules cached, about 40 out) | about $0.00006 |
| "Show more" (same call's answer) | $0 |
| Database search | $0 |

So a normal question goes from about $0.00009 to about $0.00015, and an Arabizi question from about $0.006 to about $0.0061. One-time: embedding 30,000 items costs about 1 cent.

**Why one call that ranks 8 is cheaper than several calls:** AI cost is per call (the fixed rules, then the candidates), not per result. One call that orders 8 costs almost the same as one that picks 1, and much less than 4 separate calls.

**Ways to keep tokens down (all part of the build):**

1. Skip the rerank call when there is nothing to rank (fewer than 5 candidates, or nothing found) and when the same question with the same candidates was ranked in the last 24 hours.
2. Short numbers (1 to 16) for candidates, not database ids, and one short line each.
3. The AI never sees the job list or owners' text.
4. A slimmer understand prompt: drop the English name of child categories whose slug already says it. About a quarter fewer tokens, which matters most for Gemini, where every token is paid in full.
5. The rerank call always uses the cheap model, even for an Arabizi question: it reads our clean English fact lines, not Arabizi.

These are estimates from measured prompt sizes. After the build they are replaced by the real `assist_log` numbers, with the rerank call logged as its own row so its cost shows separately.

---

## 7. Tradeoffs and choices

### 7.1 Where the vectors live: pgvector now, Qdrant when measured

Founder decision, 2026-11-30.

| | pgvector (in our Postgres) | Qdrant (separate service) |
|---|---|---|
| Filtering by distance, category, open now, rating, expiry | One SQL query, joined with the PostGIS search Haddak already has | Every field must be copied into Qdrant with each vector, and kept in sync. Qdrant supports geo filters |
| Staying in sync | Same transaction as the owner's edit: cannot drift | Two databases. When an owner deletes an item or a business closes, Qdrant must be updated too; if that fails, Jarak shows something that no longer exists. Needs a retry queue |
| Scale | Fine up to a few million vectors with HNSW ([Supabase benchmark](https://supabase.com/blog/increase-performance-pgvector-hnsw)) | Built for tens of millions and more |
| True BM25 | No (section 5.2) | Yes, as sparse vectors next to the meaning vectors |
| Cost | Included in Supabase. The free plan's database is about 500 MB | Free test cluster: 1 GB memory, 4 GB disk ([Qdrant pricing](https://qdrant.tech/pricing/%20)). Production is the usage-based Standard tier, which has no published dollar rate |
| Running it | Nothing new | Another service, key, bill and region |

**Haddak's size:** about 8,000 businesses today. Even every business in Lebanon with full menus is a few hundred thousand records. Both options handle that.

**The boundary that makes switching easy:** the whole app calls one function, `retrieve(query) -> ranked records`. Moving to Qdrant means copying the vectors and rewriting that one function; nothing else changes.

**Move to Qdrant when any of these is measured:**

- more than about 150,000 indexed records;
- the database near its size limit;
- retrieval slower than about 300 ms for 1 in 20 questions;
- the eval shows true BM25 clearly better than Postgres full-text.

**Others, in brief:** Pinecone (hosted only, no self-host, priced per use), Weaviate and Milvus (powerful, more to run). None beats pgvector at Haddak's size, and Qdrant is the strongest fit if we outgrow it.

### 7.2 Embedding models

None reads Arabizi well, which is why the understand call rewrites the item into English and Arabic first (section 5.1). Candidates, to be compared on the eval (section 8):

| Model | Notes |
|---|---|
| OpenAI text-embedding-3-small | $0.02 per million tokens; can shorten vectors to 512 numbers. We already have an OpenAI key |
| Google Gemini embeddings | We already have a Google key |
| Cohere embed multilingual | Strong on Arabic in published comparisons |
| Voyage multilingual | Recommended alongside Claude; one more account |
| BGE-M3 (open source) | Free and good at Arabic, but we would have to host it |

### 7.3 No framework

LangChain, LlamaIndex and Haystack are made for this, but Haddak's pipeline is three plain functions (understand, retrieve, rerank) in code the founder already knows. A framework adds a lot to learn and debug for no gain at this size (CLAUDE.md: keep the backend plain and readable).

### 7.4 No estimated item prices

Considered and dropped (section 5.3): trust, owner disputes, and items too vague to price ("chicken").

### 7.5 Keeping the database clean

One table per source, each row with its source and date, and an index that is only a copy (section 3). Adding a new source later means a new table and a line in `reindex_provider`, not a change to existing data.

---

## 8. Evals

**Built and measured on 2026-12-01** (`scripts/eval_retrieval.py`, its own `haddak_eval` database; the questions are in `backend/evals/retrieval_questions.jsonl`, the 29 invented businesses in `backend/evals/retrieval_menus.json`). 77 questions so far, not 150: 46 exact names in English and Arabic, 2 Arabic-only menus, 7 typos, 6 meaning-only, 9 with filters (price, rating, category, distance) and 5 that must find nothing. The founder still reviews them (13.4).

| Mode | hit@4 | recall@8 | MRR | clean |
|---|---|---|---|---|
| Postgres full-text only | 79% | 76% | 0.77 | 100% |
| Trigram only | 86% | 85% | 0.86 | 100% |
| Full-text + trigram (no vectors) | 86% | 85% | 0.86 | 100% |
| Vectors only | 92% | 84% | 0.92 | 99% |
| **Hybrid (all three), what the app uses** | **97%** | **95%** | **0.97** | **99%** |

What the numbers decided:

- **Vectors stay on** (phase 3 asked for a measured gain): +11 points of hit@4 over keywords alone, all 6 meaning questions found ("dessert", "seafood", "phone cover"…).
- **Spelling threshold 0.6** (`knowledge.TRIGRAM_MIN`): at 0.5 "chicken tenders" also found "chicken shawarma" and "tyre change" found "oil change"; at 0.6 every keyword answer was clean and "capuccino", "croisant", "fatoush" were still found. A changed vowel ("shawerma" for "shawarma", similarity 0.5) is left to the vectors.
- **Two meaning thresholds** (`VECTOR_MIN` 0.4, `VECTOR_ALONE_MIN` 0.5): a row the keywords also found counts from 0.4; a row found only by meaning needs 0.5. With one threshold of 0.4, "shrimp" found a fish restaurant and "sushi" found bakeries.
- **Word matches first** (found in the real test with sample menus): a place found only by meaning ("Zaatar manousheh" for "shawarma") comes after every place whose menu has the word, and "cheapest" picks the cheapest *word* match at each place, not a cheaper item that only means something close.
- The one unclean answer left: "chicken tenders" within 1 km shows other chicken items (the exam expects nothing there).
- True BM25 was not compared yet (needs ParadeDB or Qdrant running locally); with keywords at 79% and hybrid at 97%, the gap BM25 could close is small.

**Real AI calls, measured 2026-12-01** (local backend, `assist_log`): the understanding prompt is 3,697 tokens; a cached gpt-6-luna question costs $0.00010, the first uncached one $0.00052. The meaning vectors of 135 sample menu items cost about $0.00002. **Gemini answered 503 and 504 (Google's side) to every Arabizi question**, so they fell back to keywords; gpt-6-luna understood "bade fast food mni7 fi djej ta7t el 12$" perfectly but read "baddé 2reydes" (shrimp) as a plumber.

**What they are.** The prompts are fixed texts we write: the understand prompt and the rerank prompt. The eval is a fixed exam for the whole pipeline: about 150 example questions, each with its right answers written next to it. We run all of them and get a score ("the right business is in the first 4 cards for 87% of questions"). Every later change runs the same exam: a new prompt wording, another embedding model, BM25, a move to Qdrant. If the score goes up, the change stays; if it goes down, it is undone. Without it we would be guessing.

**The test set:**

- About 150 questions in Arabic, Arabizi, English, French and mixes, including typos.
- Kinds: items ("chicken under $12"), services ("someone to fix my AC"), price checks, places ("in Hamra"), ratings ("a good one"), and questions that should find nothing (shrimp when no menu has it).
- Run against **test menus**: about 50 test businesses with realistic menus in the local database, clearly marked as test data and never sent to production.
- The founder reviews the questions and answers (open question 13.4).

**Scores:**

| Score | What it checks |
|---|---|
| recall@4 and recall@8 | The right business appears in the first 4 (or 8) cards |
| MRR | How high the first right answer appears |
| Price correctness | A business whose listed price breaks the limit never appears; a "price not listed" card never shows a price |
| Empty correctness | A question with no right answer shows today's normal results, not a wrong match |
| Understanding | The understand call gets the item, intent, category, place and limits right (extends the existing phrase test in `AI_ASSISTANT.md`) |
| Cost and speed | Tokens, dollars and milliseconds per question |

**Comparisons to run before choosing:**

- keyword only vs vector only vs hybrid;
- Postgres full-text vs true BM25 (ParadeDB or Qdrant run locally in Docker, free);
- 2 or 3 embedding models;
- with and without the rerank call.

**After launch, real signals:** questions that found nothing (already logged as "most wanted"), "Show more" taps (the first 4 were not enough), and contact taps after a Jarak answer (it worked).

**Tools.** A plain Python script that prints the scores is enough to start. promptfoo or Ragas (ready-made eval runners) and Langfuse (watching live AI calls) are options if the script stops being enough.

---

## 9. Prompt engineering

- **Understand prompt:** add the new fields (`intent`, `item_en`, `item_ar`, `min_rating`, `amount`) with examples in Arabizi, Arabic and English; slim the category list (section 6). It stays byte-for-byte the same between requests, so it stays cached.
- **Rerank prompt:** short fixed rules ("pick the 8 that best answer the question; prefer exact item matches; respect the limits; return only numbers"). The candidates go in as data after the rules.
- **No owner text in any prompt,** so a menu or a story cannot carry instructions to the AI.
- **Versioned prompts:** each prompt has a version number logged with every request, and a new version goes live only after it passes the eval.

---

## 10. The quick questions after a hire

Founder rules, 2026-11-30: as simple as possible for the user, never boring or annoying, and still give us the data.

```
Did you get it done with Abu Ali?           [ Yes ]  [ No ]
        │ Yes
        ▼
What did you get?        [Crispy chicken sandwich] [Taouk] [Something else]   ← their menu
How much did you pay?    [ $ ___ ]                                             ← the only typing
How was it?              ★ ★ ★ ★ ☆                                             ← the item here
                                              [ Done ]     Skip
```

- Every question can be skipped; one tap on "Skip" ends it.
- The item comes from the business's own menu (or the job list for a service), so there is nothing to type except the price.
- The stars are for that item at that business, not the whole business (that is the existing review).
- It appears once per hire, right after "Yes".

---

## 11. Privacy and safety

- Only facts businesses published publicly, and customer answers shown only as totals.
- The AI never sees the user's location, name or account. The rerank call sees only the question and our fact lines.
- No medicine prices, ever (`FAIR_PRICE.md` 2.2).
- Neutral price wording: no "expensive", "above" or similar (`FAIR_PRICE.md` 3.0).
- The privacy page already lists the AI companies a question may be sent to. The embedding company is added when one is chosen.

---

## 12. Build phases

| Phase | What | Usable on its own? |
|---|---|---|
| 1 | `offerings`: the owner's menu editor in My business and the "Menu & prices" section on the profile | Yes: people can read menus |
| 2 | `knowledge_chunks` with keyword and trigram search, the test menus and the eval script | Yes: Jarak finds items by name |
| 3 | Embeddings and hybrid search. Kept only if the eval shows a gain | Better matching by meaning |
| 4 | Jarak: fill to target, rerank, "Show more" | The full experience |
| 5 | The quick questions after a hire (`hire_feedback`) | More and fresher prices |

**Later, not now:** an easy, highly customisable way for owners to publish and update menus, including very big price lists, so they never feel overwhelmed. It also needs ideas to encourage owners and people to add menus (`IDEAS.md`, idea 31).

---

## 13. Open questions for the founder

1. How many items may one business list? (Proposed: 200.)
2. Are stories and descriptions searched by meaning too, or only menu items and services? (Proposed: only items and services by meaning; the rest by keyword. Cheaper and less noise.)
3. How many star ratings before an item's stars are shown? (Proposed: 3, like the "Fair price" badge's customer count.)
4. Reviewing the eval questions and their right answers before phase 2 is called done.
