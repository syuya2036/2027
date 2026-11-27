# PUSH を使わずに 2027 を出力する（35 文字）。
# 定数は DEPTH（スタックの深さ）からしか作れない。
# ループを使わないプログラムの中では最短で、その証明は docs/search.md にある。
DEPTH DEPTH DEPTH DEPTH   # 0 1 2 3
DUP DEPTH                 # 0 1 2 3 3 5
MUL MUL                   # 0 1 2 45
DUP MUL                   # 0 1 2 2025
ADD                       # 0 1 2027
OUTNUM
