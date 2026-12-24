"""Character-level CNN (written by notebooks/part1_phishing.ipynb)."""
from torch import nn


class CharCNN(nn.Module):
    def __init__(self, vocab_size: int, emb: int = 32, filters: int = 128, kernel: int = 5, dropout: float = 0.3):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, emb, padding_idx=0)
        self.conv = nn.Conv1d(emb, filters, kernel)
        self.dropout = nn.Dropout(dropout)
        self.out = nn.Linear(filters, 1)

    def forward(self, x):                                   # x: (batch, L) character indices
        h = self.embedding(x).transpose(1, 2)               # (batch, emb, L)
        h = self.conv(h).relu().amax(dim=2)                 # global max pooling: (batch, filters)
        return self.out(self.dropout(h)).squeeze(1)         # one logit per URL
