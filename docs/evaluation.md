# RAG Evaluation Methodology

DocuMind separates retrieval evaluation from generation verification using standard information retrieval metrics:

- **Recall@K**: `|Retrieved_K ∩ Relevant| / |Relevant|` — measures whether all ground-truth supporting chunks appear in the top K results.
- **Precision@K**: `|Retrieved_K ∩ Relevant| / min(K, |Retrieved_K|)` — measures signal-to-noise ratio in retrieved context.
- **Mean Reciprocal Rank (MRR)**: `1 / rank_first_relevant` averaged across queries — rewards placing the highest-utility chunk at rank 1.
- **Retrieval Failure Rate**: Fraction of answerable queries returning zero relevant chunks.
- **Citation Validity Rate**: Fraction of generated answers whose cited chunk IDs are 100% present in the retrieved chunk pool.
- **Abstention Accuracy**: Fraction of unanswerable queries correctly flagged with `insufficient_evidence = true`.
