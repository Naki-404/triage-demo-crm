"""Recurrent block classifier (written by notebooks/part2_logs.ipynb)."""
from torch import nn
from torch.nn.utils.rnn import pack_padded_sequence


class SeqRNN(nn.Module):
    def __init__(self, vocab_size: int, emb: int = 16, hidden: int = 64, cell: str = "LSTM"):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, emb, padding_idx=0)
        self.rnn = getattr(nn, cell)(emb, hidden, batch_first=True)     # "LSTM" or "GRU"
        self.out = nn.Linear(hidden, 1)

    def forward(self, x, lengths):
        packed = pack_padded_sequence(self.embedding(x), lengths.cpu(), batch_first=True, enforce_sorted=False)
        _, state = self.rnn(packed)                                      # state at the last real event
        h = state[0] if isinstance(state, tuple) else state
        return self.out(h[-1]).squeeze(1)
