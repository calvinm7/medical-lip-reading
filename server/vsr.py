"""Model wrapper for the mpc001 VSR conformers.

Adapted from Visual_Speech_Recognition_for_Multiple_Languages
pipelines/model.py (Copyright 2023 Imperial College London,
Pingchuan Ma, Apache 2.0), extended to return n-best hypotheses
instead of only the top transcript.
"""

import json
import os
from argparse import Namespace

import torch

from espnet.asr.asr_utils import get_model_conf, torch_load
from espnet.nets.batch_beam_search import BatchBeamSearch
from espnet.nets.lm_interface import dynamic_import_lm
from espnet.nets.pytorch_backend.e2e_asr_transformer import E2E
from espnet.nets.scorers.length_bonus import LengthBonus

TOKENS_PATH = os.path.join(os.path.dirname(__file__), "tokens", "unigram5000_units.txt")


class VSRModel(torch.nn.Module):
    def __init__(
        self,
        model_path,
        model_conf,
        rnnlm=None,
        rnnlm_conf=None,
        penalty=0.0,
        ctc_weight=0.1,
        lm_weight=0.0,
        beam_size=40,
        device="cpu",
    ):
        super().__init__()
        self.device = device

        with open(model_conf, "rb") as f:
            confs = json.load(f)
        args = confs if isinstance(confs, dict) else confs[2]
        self.train_args = Namespace(**args)

        labels_type = getattr(self.train_args, "labels_type", "char")
        if labels_type == "char":
            self.token_list = self.train_args.char_list
        elif labels_type == "unigram5000":
            with open(TOKENS_PATH) as f:
                units = [line.split()[0] for line in f.read().splitlines()]
            self.token_list = ["<blank>"] + units + ["<eos>"]
        else:
            raise ValueError(f"unsupported labels_type: {labels_type}")
        self.odim = len(self.token_list)

        self.model = E2E(self.odim, self.train_args)
        self.model.load_state_dict(
            torch.load(model_path, map_location=lambda storage, loc: storage)
        )
        self.model.to(device=self.device).eval()

        self.beam_search = build_beam_search(
            self.model,
            self.token_list,
            rnnlm,
            rnnlm_conf,
            penalty,
            ctc_weight,
            lm_weight,
            beam_size,
        )
        self.beam_search.to(device=self.device).eval()

    @torch.no_grad()
    def infer_nbest(self, data, n=3):
        """data: (1, T, 88, 88) float tensor. Returns list of
        {text, score}, best first."""
        enc_feats = self.model.encode(data.to(self.device))
        nbest_hyps = self.beam_search(enc_feats)
        results = []
        for hyp in nbest_hyps[:n]:
            d = hyp.asdict()
            token_ids = d["yseq"][1:]
            text = "".join(
                self.token_list[int(i)] for i in token_ids
            )
            text = (
                text.replace("<eos>", "")
                .replace("▁", " ")       # unigram subwords (EN)
                .replace("<space>", " ")  # char vocabularies (ES)
                .strip()
            )
            results.append({"text": text, "score": float(d["score"])})
        return results


def build_beam_search(
    model,
    token_list,
    rnnlm=None,
    rnnlm_conf=None,
    penalty=0.0,
    ctc_weight=0.1,
    lm_weight=0.0,
    beam_size=40,
):
    sos = model.odim - 1
    eos = model.odim - 1
    scorers = model.scorers()

    if not rnnlm:
        lm = None
    else:
        lm_args = get_model_conf(rnnlm, rnnlm_conf)
        lm_model_module = getattr(lm_args, "model_module", "default")
        lm_class = dynamic_import_lm(lm_model_module, lm_args.backend)
        lm = lm_class(len(token_list), lm_args)
        torch_load(rnnlm, lm)
        lm.eval()

    scorers["lm"] = lm
    scorers["length_bonus"] = LengthBonus(len(token_list))
    weights = {
        "decoder": 1.0 - ctc_weight,
        "ctc": ctc_weight,
        "lm": lm_weight,
        "length_bonus": penalty,
    }
    return BatchBeamSearch(
        beam_size=beam_size,
        vocab_size=len(token_list),
        weights=weights,
        scorers=scorers,
        sos=sos,
        eos=eos,
        token_list=token_list,
        pre_beam_score_key=None if ctc_weight == 1.0 else "decoder",
    )
