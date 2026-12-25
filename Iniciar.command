#!/bin/zsh -l
# Dois cliques para ligar o sistema. Feche esta janela para desligar.
cd "$(dirname "$0")"
(sleep 1; open "http://localhost:4321/#$(sed -E 's/.*"chave":"([^"]+)".*/\1/' dados/config.json)") &
exec node servidor.js
