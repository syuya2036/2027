# 入力をそのまま出力する。INCHR は入力が尽きると -1 を積む。
INCHR DUP 1 ADD WHILE      # c が -1 でない間
  OUTCHR
  INCHR DUP 1 ADD
END
DROP
