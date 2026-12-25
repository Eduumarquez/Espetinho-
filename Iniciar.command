#!/bin/zsh -l
# Dois cliques para ligar o sistema. Feche esta janela para desligar.
cd "$(dirname "$0")"
abrir() { open "http://localhost:4321/#$(sed -E 's/.*"chave":"([^"]+)".*/\1/' dados/config.json)"; }
no_ar() { curl -s -m 2 -o /dev/null http://localhost:4321/; }
if no_ar; then echo "Já estava ligado."; abrir; exit; fi
echo "Se o Mac pedir acesso à pasta, clique em Permitir."
(for i in {1..300}; do sleep 1; if no_ar; then abrir; break; fi; done) &
exec node servidor.js
