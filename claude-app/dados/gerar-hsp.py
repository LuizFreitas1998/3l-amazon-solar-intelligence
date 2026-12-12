"""Gera public/hsp-municipios.json: irradiação global horizontal média mensal (Atlas Brasileiro
de Energia Solar 2ª ed., 2017, INPE/LABREN, grade de 0,1°) no ponto da grade mais próximo da sede
de cada município (coordenadas IBGE via kelvins/municipios-brasileiros).
Uso: python3 gerar-hsp.py global_horizontal_means.csv municipios.csv estados.csv saida.json"""
import csv, json, sys, math
atlas, mun, est, saida = sys.argv[1:5]
grade = {}
with open(atlas, encoding="utf-8") as f:
    for r in csv.DictReader(f, delimiter=";"):
        k = (round(float(r["LON"]) * 10), round(float(r["LAT"]) * 10))
        grade[k] = [int(r[m]) for m in "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split()]
ufs = {}
with open(est, encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        ufs[r["codigo_uf"]] = r["uf"]
out, longe = [], 0
with open(mun, encoding="utf-8") as f:
    for r in csv.DictReader(f):
        lat, lon = float(r["latitude"]), float(r["longitude"])
        melhor = None
        for raio in range(0, 6):
            for dx in range(-raio - 1, raio + 2):
                for dy in range(-raio - 1, raio + 2):
                    k = (round(lon * 10) + dx, round(lat * 10) + dy)
                    if k in grade:
                        d = math.hypot(k[0] / 10 - lon, k[1] / 10 - lat)
                        if melhor is None or d < melhor[0]:
                            melhor = (d, k)
            if melhor:
                break
        if not melhor:
            print("sem ponto:", r["nome"]); continue
        if melhor[0] > 0.15: longe += 1
        out.append([int(r["codigo_ibge"]), r["nome"], ufs[r["codigo_uf"]], round(lat, 4), round(lon, 4), grade[melhor[1]]])
out.sort(key=lambda x: (x[2], x[1]))
json.dump({"fonte": "Atlas Brasileiro de Energia Solar, 2ª edição (2017), INPE/LABREN: irradiação global horizontal média diária mensal (Wh/m²·dia), ponto da grade de 0,1° mais próximo da sede do município.", "municipios": out}, open(saida, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(len(out), "municípios;", longe, "com ponto a mais de 0,15°")
