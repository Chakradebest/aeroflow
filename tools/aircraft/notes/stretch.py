# How the longer types differ: nose and tail relative to the wing, read from the makers' own drawings.
import sys; sys.path.insert(0,'tools/aircraft')
import numpy as np
from compare import *
for short,long in (('A350-900','A350-1000'),('A330-300','A330-900'),('767-300ER','767-400ER'),('737-800','737-700')):
    for n in (short,long):
        f,u=DRAWINGS[n]; raw=np.load(SOURCE/'drawings'/'flat'/f'{f}.npy'); print(n,f,u,raw.shape,'extent',np.ptp(raw[:,::2]).round(1),np.ptp(raw[:,1::2]).round(1))
