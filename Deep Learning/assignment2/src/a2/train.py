"""Training loop shared by the CNN and the recurrent model (written by notebooks/part1_phishing.ipynb)."""
import copy
import time

import numpy as np
import pandas as pd
import torch
from torch import nn
from sklearn.metrics import average_precision_score


@torch.no_grad()
def predict_proba(model, inputs, batch_size: int = 2048) -> np.ndarray:
    """Scores in [0, 1]. `inputs` is a tuple of tensors passed to model(*batch); lengths stay on the CPU."""
    model.eval()
    device = next(model.parameters()).device
    out = []
    for i in range(0, len(inputs[0]), batch_size):
        batch = [inputs[0][i:i + batch_size].to(device)] + [t[i:i + batch_size] for t in inputs[1:]]
        out.append(torch.sigmoid(model(*batch).double()).cpu())
    return torch.cat(out).numpy()


def fit(model, train_inputs, y_train, val_inputs, y_val, *, lr=1e-3, batch_size=256, max_epochs=10,
        patience=2, seed=42):
    """Adam + weighted BCE, early stopping on validation PR-AUC, returns the best checkpoint and the history."""
    device = next(model.parameters()).device
    y = torch.as_tensor(np.asarray(y_train), dtype=torch.float32)
    pos_weight = float((y == 0).sum() / (y == 1).sum())          # negatives / positives on train
    loss_fn = nn.BCEWithLogitsLoss(pos_weight=torch.tensor(pos_weight, device=device))
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    gen = torch.Generator().manual_seed(seed)
    history, best_ap, best_state, best_epoch, bad = [], -1.0, None, 0, 0
    for epoch in range(1, max_epochs + 1):
        model.train()
        t0, total = time.time(), 0.0
        for idx in torch.randperm(len(y), generator=gen).split(batch_size):
            batch = [train_inputs[0][idx].to(device)] + [t[idx] for t in train_inputs[1:]]
            opt.zero_grad(set_to_none=True)
            loss = loss_fn(model(*batch), y[idx].to(device))
            loss.backward()
            opt.step()
            total += loss.item() * len(idx)
        val_ap = float(average_precision_score(y_val, predict_proba(model, val_inputs)))
        history.append({"epoch": epoch, "train_loss": total / len(y), "val_PR_AUC": val_ap, "seconds": time.time() - t0})
        print(f"epoch {epoch:2d}  train loss {total / len(y):.5f}  val PR-AUC {val_ap:.6f}  ({time.time() - t0:.1f} s)")
        if val_ap > best_ap:
            best_ap, best_state, best_epoch, bad = val_ap, copy.deepcopy(model.state_dict()), epoch, 0
        else:
            bad += 1
            if bad >= patience:
                print(f"early stop; best epoch {best_epoch}")
                break
    model.load_state_dict(best_state)
    return model, pd.DataFrame(history), {"best_epoch": best_epoch, "best_val_PR_AUC": best_ap, "pos_weight": pos_weight}
