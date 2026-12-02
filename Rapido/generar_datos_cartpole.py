"""Genera las tres bases de datos de CartPole con un experto de Stable-Baselines3.

Se ejecuta en el entorno online_rl (el cuaderno lo lanza solo, o a mano con:
    conda activate online_rl
    python generar_datos_cartpole.py --salida datos_cartpole --transiciones 50000
)
"""
import argparse, json, os, time
import numpy as np
import gymnasium as gym
import torch
from stable_baselines3 import DQN
from stable_baselines3.common.evaluation import evaluate_policy
from stable_baselines3.common.callbacks import EvalCallback, StopTrainingOnRewardThreshold

ap = argparse.ArgumentParser()
ap.add_argument("--salida", default="datos_cartpole")
ap.add_argument("--transiciones", type=int, default=50_000)
ap.add_argument("--pasos_experto", type=int, default=150_000)
ap.add_argument("--semilla", type=int, default=0)
args = ap.parse_args()
os.makedirs(args.salida, exist_ok=True)
dispositivo = "cuda" if torch.cuda.is_available() else "cpu"
print(f"Dispositivo: {dispositivo}", flush=True)

# 1. Entrenar (o cargar) el experto. Hiperparámetros de RL Baselines3 Zoo para CartPole-v1.
ruta_experto = os.path.join(args.salida, "experto_dqn.zip")
env = gym.make("CartPole-v1")
if os.path.exists(ruta_experto):
    experto = DQN.load(ruta_experto, device=dispositivo)
    print("Experto cargado de disco", flush=True)
else:
    t0 = time.time()
    experto = DQN("MlpPolicy", env, learning_rate=2.3e-3, batch_size=64, buffer_size=100_000,
                  learning_starts=1000, gamma=0.99, target_update_interval=10, train_freq=256,
                  gradient_steps=128, exploration_fraction=0.16, exploration_final_eps=0.04,
                  policy_kwargs=dict(net_arch=[256, 256]), seed=args.semilla, device=dispositivo, verbose=0)
    # Se evalúa cada 5.000 pasos, se guarda el mejor modelo y se para al llegar a 490 de 500
    parar = StopTrainingOnRewardThreshold(reward_threshold=490, verbose=0)
    evaluador = EvalCallback(gym.make("CartPole-v1"), callback_on_new_best=parar, n_eval_episodes=10,
                             eval_freq=5000, best_model_save_path=args.salida, deterministic=True, verbose=0)
    experto.learn(total_timesteps=args.pasos_experto, callback=evaluador)
    experto = DQN.load(os.path.join(args.salida, "best_model.zip"), device=dispositivo)
    experto.save(ruta_experto)
    print(f"Experto entrenado en {time.time() - t0:.0f} s", flush=True)
media, desv = evaluate_policy(experto, env, n_eval_episodes=20, deterministic=True)
print(f"Retorno del experto: {media:.1f} ± {desv:.1f} (máximo 500)", flush=True)


def recoger(nombre, prob_aleatoria, n_trans, semilla):
    """Recoge n_trans transiciones: con prob_aleatoria se toma una acción al azar, si no, la del experto."""
    rng = np.random.default_rng(semilla)
    e = gym.make("CartPole-v1")
    O, A, R, T, TR, retornos = [], [], [], [], [], []
    ep = 0
    while len(O) < n_trans:
        o, _ = e.reset(seed=semilla * 100_000 + ep)
        fin, ret = False, 0.0
        while not fin:
            if rng.random() < prob_aleatoria:
                a = int(rng.integers(2))
            else:
                a = int(experto.predict(o, deterministic=True)[0])
            o2, r, term, trunc, _ = e.step(a)
            O.append(o); A.append(a); R.append(r); T.append(term); TR.append(trunc)
            o, fin, ret = o2, term or trunc, ret + r
        retornos.append(ret); ep += 1
    TR[-1] = TR[-1] or not T[-1]  # el último episodio cierra el conjunto
    np.savez_compressed(os.path.join(args.salida, f"{nombre}.npz"),
                        observaciones=np.array(O, np.float32), acciones=np.array(A, np.int64),
                        recompensas=np.array(R, np.float32), terminales=np.array(T, bool),
                        truncados=np.array(TR, bool))
    print(f"{nombre}: {len(O)} transiciones, {ep} episodios, retorno medio {np.mean(retornos):.1f}", flush=True)
    return {"transiciones": len(O), "episodios": ep, "retorno_medio": float(np.mean(retornos))}


resumen = {"retorno_experto": float(media),
           "BD1": recoger("BD1", 1.0, args.transiciones, 1),
           "BD2": recoger("BD2", 0.3, args.transiciones, 2),
           "BD3": recoger("BD3", 0.0, args.transiciones, 3)}
json.dump(resumen, open(os.path.join(args.salida, "resumen.json"), "w"), indent=2)
print("Listo", flush=True)
