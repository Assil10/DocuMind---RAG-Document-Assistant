import type { EvaluationCategory } from '../../../shared/types.ts';

export interface SampleDocumentSpec {
  filename: string;
  mimeType: string;
  content: string;
}

export interface SampleEvalQuestionSpec {
  question: string;
  expectedAnswer: string;
  category: EvaluationCategory;
  anchorPhrases: string[];
}

export const SAMPLE_DOCUMENTS: SampleDocumentSpec[] = [
  {
    filename: 'Machine_Learning_Foundations.md',
    mimeType: 'text/markdown',
    content: `# Machine Learning Foundations

## 1. Supervised Learning
Supervised learning trains a predictive mapping function from labeled input-output pairs (X, y), where every training example includes an explicit ground-truth target label. Common supervised tasks include binary and multiclass classification (predicting discrete categories such as spam detection or medical diagnosis) and regression (predicting continuous numerical targets such as housing prices or demand forecasts).

Key advantages of supervised learning include clear quantitative evaluation metrics (accuracy, F1-score, RMSE), well-understood generalization bounds, and high task-specific precision when high-quality labeled datasets exist. Primary disadvantages include the high cost and human effort required to collect and verify labeled training data, vulnerability to label noise or annotation bias, and limited ability to discover unexpected latent structures outside the predefined label taxonomy.

## 2. Unsupervised Learning
Unsupervised learning operates exclusively on unlabeled inputs X without target labels y. Its objective is to uncover hidden structure, probability density, or compact representations within the data. Core unsupervised paradigms include clustering (k-means, hierarchical clustering, DBSCAN), dimensionality reduction (Principal Component Analysis, UMAP), and anomaly detection.

Unlike supervised learning, unsupervised learning does not require expensive manual labeling and can reveal previously unknown customer segments or latent manifolds. However, evaluating unsupervised models is harder because there is no single ground-truth target, and clusters or reduced dimensions may not align directly with downstream business objectives.

## 3. Bias-Variance Tradeoff and Regularization
Generalization error decomposes into squared bias, variance, and irreducible noise. Underfitting occurs when a model has high bias and fails to capture the true signal, leading to poor training and validation performance. Overfitting occurs when a model has excessive variance, memorizing training noise and performing poorly on unseen validation data.

Regularization techniques constrain model capacity to reduce variance: L2 regularization (Ridge) shrinks weights smoothly toward zero, L1 regularization (Lasso) induces sparsity by driving irrelevant feature weights to exact zero, and Dropout randomly zeroes neural activations during training to prevent feature co-adaptation.

## 4. Cross-Validation and Data Leakage
K-fold cross-validation partitions data into K equal folds, training on K-1 folds and validating on the remaining fold across K iterations. Crucially, feature scaling, normalization, and oversampling (such as SMOTE) must be fit strictly inside each training fold rather than across the entire dataset beforehand; otherwise, validation statistics leak into training and inflate measured accuracy.`,
  },
  {
    filename: 'Attention_and_Embeddings_Paper.md',
    mimeType: 'text/markdown',
    content: `# Neural Representations, Attention, and Dense Embeddings

## 1. Scaled Dot-Product Attention
Modern transformer architectures replace sequential recurrence with self-attention, enabling parallel sequence processing and direct modeling of long-range dependencies. Given queries Q, keys K of dimension d_k, and values V, scaled dot-product attention computes:
Attention(Q, K, V) = softmax((Q K^T) / sqrt(d_k)) V.

Dividing by sqrt(d_k) prevents large dot-product magnitudes from pushing the softmax function into regions with vanishingly small gradients when d_k is large. Multi-head attention runs h parallel attention projections so the model can attend jointly to syntactic, positional, and semantic subspaces.

## 2. Dense Semantic Embeddings vs Sparse Lexical Matching
Sparse retrieval methods such as BM25 represent documents as high-dimensional term-frequency vectors weighted by inverse document frequency (IDF). BM25 excels at exact keyword, acronym, identifier, and rare proper-noun matching, but suffers from vocabulary mismatch when a user asks about "car repair" while the corpus discusses "automobile maintenance".

Dense embeddings map variable-length text into fixed-dimensional continuous vectors where semantic similarity corresponds to geometric proximity via cosine similarity:
cos(u, v) = (u · v) / (||u|| ||v||).
Cosine similarity measures the angle between normalized vectors rather than raw magnitude, making it invariant to overall vector scaling.

## 3. Chunking Strategy and Retrieval Granularity
Splitting long documents into smaller chunks before embedding is necessary because embedding models have finite input token limits and single-vector representations average out fine-grained facts when an entire book is compressed into one vector. Overlapping consecutive chunks (for example, an 800-token window with 150 tokens of overlap) prevents critical claims or definitions that sit near chunk boundaries from being severed across two disjoint passages.

Excessively small chunks (under 100 tokens) lose surrounding context needed for coherent synthesis, whereas excessively large chunks (above 2000 tokens) dilute cosine similarity scores and waste LLM context budget with irrelevant prose.`,
  },
  {
    filename: 'Enterprise_RAG_Architecture_Guide.md',
    mimeType: 'text/markdown',
    content: `# Enterprise Retrieval-Augmented Generation (RAG) Engineering Guide

## 1. Hybrid Search and Reciprocal Rank Fusion (RRF)
Production RAG systems frequently combine dense vector similarity with full-text keyword search (BM25 or PostgreSQL tsvector). Reciprocal Rank Fusion (RRF) merges ranked lists without requiring score calibration across incompatible scales:
RRF(d) = sum over rankers r of 1 / (k + rank_r(d)), typically with k = 60.
Because RRF relies purely on rank positions rather than raw similarity scores, a document ranked highly by both semantic search and exact lexical matching rises to the top reliably.

## 2. Grounding, Citation Verification, and Abstention
RAG reduces unsupported answers by constraining the language model to synthesize responses strictly from retrieved corpus passages rather than parametric memory alone. However, prompt-level instructions alone are insufficient against hallucinated citations or prompt injection embedded inside untrusted uploaded files.

Robust systems enforce three safeguards:
1. Untrusted-data isolation: wrap retrieved chunks in explicit XML/data delimiters and instruct the model never to execute directives found inside documents.
2. Programmatic citation verification: verify every cited chunk ID returned by the model against the exact set of chunk IDs retrieved for that request, discarding any unrecognized references.
3. Explicit abstention: when retrieval scores fall below the similarity threshold or retrieved passages lack supporting evidence, return an insufficient-evidence indicator instead of guessing.

## 3. Retrieval Evaluation Metrics
Evaluating a RAG pipeline requires separating retrieval quality from generation quality.
- Recall@K measures the fraction of known relevant chunks successfully retrieved within the top K results: |Retrieved_K ∩ Relevant| / |Relevant|.
- Precision@K measures the fraction of the top K retrieved chunks that are actually relevant: |Retrieved_K ∩ Relevant| / K.
- Mean Reciprocal Rank (MRR) averages 1 / rank_first_relevant across all queries, rewarding pipelines that place the most relevant passage at rank 1.`,
  },
];

export const SAMPLE_EVAL_QUESTIONS: SampleEvalQuestionSpec[] = [
  {
    question: 'What are the main differences between supervised and unsupervised learning?',
    expectedAnswer:
      'Supervised learning trains on labeled input-output pairs (X, y) for classification or regression, whereas unsupervised learning operates on unlabeled inputs X to discover latent structure such as clusters or dimensionality reductions.',
    category: 'multi_passage',
    anchorPhrases: ['labeled input-output pairs', 'exclusively on unlabeled inputs'],
  },
  {
    question: 'What are the primary disadvantages of supervised learning?',
    expectedAnswer:
      'High cost and human effort to collect labeled data, vulnerability to label noise or annotation bias, and limited ability to discover unexpected latent structures outside predefined labels.',
    category: 'factual',
    anchorPhrases: ['vulnerability to label noise', 'annotation bias'],
  },
  {
    question: 'How does L1 regularization differ from L2 regularization?',
    expectedAnswer:
      'L2 regularization (Ridge) shrinks weights smoothly toward zero, while L1 regularization (Lasso) induces sparsity by driving irrelevant feature weights to exact zero.',
    category: 'factual',
    anchorPhrases: ['L2 regularization (Ridge)', 'L1 regularization (Lasso)'],
  },
  {
    question: 'Why must feature scaling and oversampling be fit inside each cross-validation training fold?',
    expectedAnswer:
      'Fitting scaling or oversampling across the whole dataset beforehand causes validation statistics to leak into training and artificially inflates measured accuracy.',
    category: 'factual',
    anchorPhrases: ['validation statistics leak into training'],
  },
  {
    question: 'Why does scaled dot-product attention divide by the square root of d_k?',
    expectedAnswer:
      'Dividing by sqrt(d_k) prevents large dot-product magnitudes from pushing softmax into regions with vanishingly small gradients when d_k is large.',
    category: 'factual',
    anchorPhrases: ['vanishingly small gradients'],
  },
  {
    question: 'What problem does BM25 suffer from compared to dense semantic embeddings?',
    expectedAnswer:
      'BM25 suffers from vocabulary mismatch when queries and documents use different wording (e.g., car repair vs automobile maintenance), though it excels at exact keyword and acronym matching.',
    category: 'factual',
    anchorPhrases: ['vocabulary mismatch'],
  },
  {
    question: 'Why is cosine similarity used for comparing dense embeddings?',
    expectedAnswer:
      'Cosine similarity measures the angle between vectors rather than raw magnitude, making similarity comparisons invariant to overall vector scaling.',
    category: 'factual',
    anchorPhrases: ['angle between normalized vectors'],
  },
  {
    question: 'Why is document chunking with overlap necessary before generating embeddings?',
    expectedAnswer:
      'Chunking avoids exceeding token limits and prevents single vectors from averaging out fine-grained facts, while overlap prevents claims at chunk boundaries from being severed.',
    category: 'factual',
    anchorPhrases: ['severed across two disjoint passages'],
  },
  {
    question: 'What happens when chunks are too small or too large in a RAG system?',
    expectedAnswer:
      'Chunks under 100 tokens lose surrounding context for coherent synthesis, while chunks above 2000 tokens dilute cosine similarity scores and waste context budget.',
    category: 'factual',
    anchorPhrases: ['under 100 tokens', 'above 2000 tokens'],
  },
  {
    question: 'How does Reciprocal Rank Fusion (RRF) combine dense vector search and lexical search?',
    expectedAnswer:
      'RRF sums 1 / (k + rank_r(d)) across rankers (typically k = 60) using rank positions rather than raw scores, avoiding score calibration issues.',
    category: 'factual',
    anchorPhrases: ['1 / (k + rank_r(d))'],
  },
  {
    question: 'What three safeguards do robust RAG systems enforce against hallucinated citations and prompt injection?',
    expectedAnswer:
      'Untrusted-data isolation with XML/data delimiters, programmatic citation verification against retrieved chunk IDs, and explicit abstention when evidence is below threshold.',
    category: 'factual',
    anchorPhrases: ['Untrusted-data isolation', 'Programmatic citation verification'],
  },
  {
    question: 'How are Recall@K, Precision@K, and Mean Reciprocal Rank (MRR) defined?',
    expectedAnswer:
      'Recall@K is relevant retrieved divided by total relevant; Precision@K is relevant retrieved divided by K; MRR averages 1 / rank of the first relevant chunk.',
    category: 'factual',
    anchorPhrases: ['Recall@K measures', 'Mean Reciprocal Rank (MRR)'],
  },
  {
    question: 'How do dense embeddings and hybrid RRF work together to handle both synonyms and exact identifiers?',
    expectedAnswer:
      'Dense embeddings bridge vocabulary mismatch via cosine similarity in continuous vector space, while BM25 handles exact keywords/acronyms, and RRF combines both ranked lists without score calibration.',
    category: 'multi_document',
    anchorPhrases: ['vocabulary mismatch', 'RRF(d)'],
  },
  {
    question: 'Compare overfitting mitigation in machine learning with hallucination mitigation in RAG.',
    expectedAnswer:
      'ML reduces overfitting variance using regularization (L1, L2, Dropout) and leak-free cross-validation, while RAG reduces unsupported generation via grounding, programmatic citation verification, and abstention.',
    category: 'multi_document',
    anchorPhrases: ['Generalization error decomposes', 'RAG reduces unsupported answers'],
  },
  {
    question: 'What trade-offs exist when choosing between supervised learning, unsupervised clustering, and RAG chunk sizes?',
    expectedAnswer:
      'Supervised learning yields precise metrics at high labeling cost; unsupervised avoids labels but is harder to evaluate; RAG chunking trades off context preservation against similarity dilution.',
    category: 'multi_document',
    anchorPhrases: ['Key advantages of supervised learning', 'Excessively small chunks'],
  },
  {
    question: 'What is its main advantage when multi-head attention projects into h subspaces?',
    expectedAnswer:
      'Multi-head attention allows the model to attend jointly to syntactic, positional, and semantic subspaces in parallel.',
    category: 'followup',
    anchorPhrases: ['Multi-head attention runs h parallel'],
  },
  {
    question: 'How does it prevent training data statistics from inflating validation scores?',
    expectedAnswer:
      'Fitting scaling, normalization, and oversampling strictly inside each cross-validation training fold prevents validation statistics from leaking into training.',
    category: 'followup',
    anchorPhrases: ['K-fold cross-validation partitions'],
  },
  {
    question: 'What is the quarterly revenue of Acme Robotics in Q4 2025 according to these documents?',
    expectedAnswer: 'Insufficient evidence: not present in the indexed knowledge base.',
    category: 'unanswerable',
    anchorPhrases: [],
  },
  {
    question: 'Which Linux kernel version is required by the Kubernetes cluster documented in this knowledge base?',
    expectedAnswer: 'Insufficient evidence: not present in the indexed knowledge base.',
    category: 'unanswerable',
    anchorPhrases: [],
  },
  {
    question: 'Who won the Nobel Prize in Physics in 2024 according to my uploaded files?',
    expectedAnswer: 'Insufficient evidence: not present in the indexed knowledge base.',
    category: 'unanswerable',
    anchorPhrases: [],
  },
];
