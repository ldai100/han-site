import sys
n = int(sys.argv[1])
print(",".join("0" if i == j else "280" for e in range(2) for i in range(n) for j in range(n)))
