"""Converte o modelo de acordes BTC (Park et al., ISMIR 2019, licença MIT) para ONNX, para correr no browser.

Ferramenta de desenvolvimento, corrida uma vez: é a única exceção à regra «só biblioteca padrão», porque precisa do
PyTorch para ler os pesos treinados. O site não a usa; usa só o resultado, em site/modelos/.

Uso (num ambiente à parte com torch, numpy, pyyaml e onnx; nunca no Python do projeto):
    git clone https://github.com/jayg996/BTC-ISMIR19 <pasta>
    python scripts/modelos/exportar_btc.py <pasta>

Escreve:
    site/modelos/btc-acordes.onnx   o modelo de vocabulário largo (170 classes), entrada [1, 108, 144] já normalizada,
                                    saída [1, 108, 170] (logits)
    site/modelos/btc-acordes.json   média e desvio da normalização, nomes das classes e parâmetros do CQT
"""
import json
import sys
from pathlib import Path

import numpy as np

np.float = float  # o código do BTC usa np.float, que o numpy já não tem

RAIZ = Path(__file__).resolve().parents[2]
SAIDA = RAIZ / "site" / "modelos"
CONFIG = {"feature_size": 144, "timestep": 108, "num_chords": 170, "input_dropout": 0.2, "layer_dropout": 0.2,
          "attention_dropout": 0.2, "relu_dropout": 0.2, "num_layers": 8, "num_heads": 4, "hidden_size": 128,
          "total_key_depth": 128, "total_value_depth": 128, "filter_size": 128, "loss": "ce", "probs_out": False}
RAIZES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
QUALIDADES = ["min", "maj", "dim", "aug", "min6", "maj6", "min7", "minmaj7", "maj7", "7", "dim7", "hdim7", "sus2", "sus4"]


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    btc = Path(sys.argv[1]).resolve()
    sys.path.insert(0, str(btc))
    import torch
    from btc_model import BTC_model

    try:
        ck = torch.load(btc / "test" / "btc_model_large_voca.pt", map_location="cpu", weights_only=True)
    except Exception:  # a média e o desvio vêm como escalares do numpy: autorizá-los só a eles
        from numpy._core.multiarray import scalar
        with torch.serialization.safe_globals([(scalar, "numpy.core.multiarray.scalar"), np.dtype, np.dtypes.Float64DType]):
            ck = torch.load(btc / "test" / "btc_model_large_voca.pt", map_location="cpu", weights_only=True)
    modelo = BTC_model(config=CONFIG)
    modelo.load_state_dict(ck["model"])
    modelo.eval()

    class SoLogits(torch.nn.Module):
        def __init__(self, m):
            super().__init__()
            self.m = m

        def forward(self, x):
            y, _ = self.m.self_attn_layers(x)
            return self.m.output_layer.output_projection(y)

    SAIDA.mkdir(parents=True, exist_ok=True)
    x = torch.zeros(1, CONFIG["timestep"], CONFIG["feature_size"])
    torch.onnx.export(SoLogits(modelo), (x,), str(SAIDA / "btc-acordes.onnx"), input_names=["cqt"],
                      output_names=["logits"], opset_version=17, dynamo=False)
    nomes = [f"{RAIZES[i // 14]}:{QUALIDADES[i % 14]}" for i in range(168)] + ["X", "N"]
    meta = {"origem": "BTC-ISMIR19 (Jonggwon Park, licença MIT), btc_model_large_voca.pt",
            "media": float(ck["mean"]), "desvio": float(ck["std"]), "classes": nomes,
            "cqt": {"sr": 22050, "hop": 2048, "bins": 144, "por_oitava": 24, "fmin": 32.703195662574764},
            "janela": CONFIG["timestep"]}
    (SAIDA / "btc-acordes.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    print("escrito:", SAIDA / "btc-acordes.onnx", (SAIDA / "btc-acordes.onnx").stat().st_size, "bytes")


if __name__ == "__main__":
    main()
