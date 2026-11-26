# 入力を逆順に出力する。文字をすべてスタックに積み、DEPTH が 0 になるまで出力する。
INCHR DUP 1 ADD WHILE
  INCHR DUP 1 ADD
END
DROP                       # 終端の -1 を捨てる
DEPTH WHILE
  OUTCHR
  DEPTH
END
