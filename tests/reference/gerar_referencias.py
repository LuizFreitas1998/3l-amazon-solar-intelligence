"""
Referências independentes para os testes do motor de cálculo.
Implementação separada em Python (numpy-financial para TIR/VPL/TIRM),
escrita sem reutilizar o código TypeScript. Gera referencias.json.
Uso: pip install numpy-financial && python3 tests/reference/gerar_referencias.py
"""
import json, math, os
import numpy_financial as npf

DIAS = [31,28,31,30,31,30,31,31,30,31,30,31]
out = {}

# 1) Finanças básicas
f = [-100, 39, 59, 55, 20]
out["financas"] = {"fluxos": f, "irr": npf.irr(f), "npv10": npf.npv(0.10, f), "mirr": npf.mirr(f, 0.10, 0.12),
                   "pmt": float(npf.pmt(0.015, 24, -10000))}

# 2) On Grid — caso residencial fictício (Manaus/AM)
cons = [520,480,500,510,540,560,600,620,610,590,560,540]
hsp = [4.2,4.3,4.4,4.3,4.5,4.8,5.0,5.3,5.4,5.1,4.8,4.4]
perdas = [0.10,0.03,0.0,0.02,0.03,0.02,0.01]
pr = 1.0
for p in perdas: pr *= (1-p)
D = 50  # bifásico
alvo = sum(max(c-D,0) for c in cons) * 1.0
fator = sum(h*d for h,d in zip(hsp,DIAS)) * pr
kwp_nec = alvo / fator
mod_wp = 585
n_mod = math.ceil(kwp_nec*1000/mod_wp)
kwp = n_mod*mod_wp/1000
inv = 5.0; dcac_alvo = 1.2
n_inv = max(1, math.ceil(kwp/(dcac_alvo*inv)))
ger = [kwp*h*d*pr for h,d in zip(hsp,DIAS)]
T, FB, CIP = 1.05, 0.28, 25.0
simult = 0.3

def balanco(ger, cons, pct, fator_t=1.0, cred=0.0):
    eco=0.0; com=0.0; sem=0.0
    for g,c in zip(ger,cons):
        auto = min(g*simult, c); inj = g-auto; imp = c-auto
        disp = cred+inj; comp = min(disp, max(imp-D,0)); cred = disp-comp
        fat = max(imp-comp, D)
        cs = max(c,D)*T*fator_t + CIP*fator_t
        cc = fat*T*fator_t + comp*FB*fator_t*pct + CIP*fator_t
        sem+=cs; com+=cc; eco+=cs-cc
    return eco, cred, sum(ger)

eco1, _, _ = balanco(ger, cons, 0.60)
out["ongrid"] = {"entrada": {"consumo": cons, "hsp": hsp, "moduloWp": mod_wp, "inversorKw": inv, "dcac": dcac_alvo,
                              "tarifa": T, "fioB": FB, "cip": CIP, "simultaneidade": simult, "ano": 2026},
                 "pr": pr, "kwpNecessario": kwp_nec, "modulos": n_mod, "kwp": kwp, "inversores": n_inv,
                 "geracaoAnual": sum(ger), "economiaAno1": eco1}

# 3) Viabilidade 25 anos
capex = 28000.0; tma=0.10; reaj=0.06; infl=0.04; deg=0.005; opex_pct=0.01; N=25
fb = {2026:0.60, 2027:0.75, 2028:0.90}
flows=[-capex]; cred=0.0; gtot=0.0; pvg=0.0; pvc=capex
for t in range(1,N+1):
    ano = 2026+t-1
    g = [x*(1-deg)**(t-1) for x in ger]
    e, cred, gs = balanco(g, cons, fb.get(ano,1.0), (1+reaj)**(t-1), cred)
    op = capex*opex_pct*(1+infl)**(t-1)
    sub = 6000*(1+infl)**(t-1) if t==12 else 0.0
    res = capex*0.05 if t==N else 0.0
    flows.append(e-op-sub+res)
    gtot+=gs; pvg+=gs/(1+tma)**t; pvc+=(op+sub-res)/(1+tma)**t
acc=flows[0]; pb=None
for t in range(1,len(flows)):
    prev=acc; acc+=flows[t]
    if acc>=0: pb=t-1+(-prev/flows[t]); break
disc=[x/(1+tma)**t for t,x in enumerate(flows)]
acc=disc[0]; pbd=None
for t in range(1,len(disc)):
    prev=acc; acc+=disc[t]
    if acc>=0: pbd=t-1+(-prev/disc[t]); break
out["viabilidade"] = {"capex":capex,"vpl":npf.npv(tma,flows),"tir":npf.irr(flows),"tirm":npf.mirr(flows,tma,tma),
                       "paybackSimples":pb,"paybackDescontado":pbd,"lcoe":pvc/pvg,"roi":(sum(flows[1:])-capex)/capex}

# 4) Precificação: P = (1-t)C / ((1-t)(1-R) - m)
C = 30000+12000+3000+2500+1500  # direto (kit, exec, eng, frete, AC)
C_dir = C*1.05  # contingência 5 %
C_ind = 1200+800
Ctot = C_dir + C_ind
s = 0.30
R = 0.0365 + 0.05*s + 0.12*(1-s) + 0.05  # PIS/COFINS cumulativo + ISS serv. + ICMS mat. + comissão
t = 0.24
m = 0.12
P = (1-t)*Ctot/((1-t)*(1-R)-m)
out["precificacao"] = {"custoTotal": Ctot, "R": R, "t": t, "preco": P, "precoMinimo08": (1-t)*Ctot/((1-t)*(1-R)-0.08)}

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "referencias.json")
with open(path,"w") as fh: json.dump(out, fh, indent=2)
print(json.dumps(out, indent=1)[:1500])
