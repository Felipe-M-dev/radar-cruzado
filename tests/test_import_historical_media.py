import struct
import sys
import tempfile
import unittest
import zlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from api_football_backfill import Cache,Invalid
from api_football_media import path_for
from import_historical_media import build_plan,apply_plan,read_index

def png(color,width=64):
    def c(name,data):
        return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data))
    return b'\x89PNG\r\n\x1a\n'+c(b'IHDR',struct.pack('>IIBBBBB',width,64,8,2,0,0,0))+c(b'IDAT',zlib.compress((b'\0'+color*width)*64))+c(b'IEND',b'')

class TestBulkHistoricalMedia(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.cache=Cache(self.root/'cache')
        self.public=self.root/'public';self.public.mkdir()
    def candidate(self,id,data,kind='players',local=False):
        row={'id':id,'kind':kind,'local':local,'names':[],'uc':False}
        p=path_for(self.cache,row);p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
        return row
    def test_import_unique_skip_duplicates_small_existing_and_corrupt(self):
        a=self.candidate(1,png(b'\0\0\0'))
        b=self.candidate(2,png(b'\xff\0\0'))
        c=self.candidate(3,png(b'\xff\0\0'))
        d=self.candidate(4,png(b'\0\xff\0',32))
        e=self.candidate(5,png(b'\0\0\xff'),'teams')
        f=self.candidate(6,b'bad')
        g=self.candidate(7,png(b'\xff\xff\xff'),local=True)
        rows=[a,b,c,d,e,f,g]
        index,counts,plan=build_plan(self.cache,rows,self.public)
        self.assertEqual(counts['players','duplicate'],2)
        self.assertEqual(counts['players','small'],1)
        self.assertEqual(counts['players','invalid'],1)
        self.assertEqual(counts['players','existing'],1)
        self.assertEqual(len(plan),2)
        self.assertFalse((self.public/'players').exists())
        apply_plan(self.cache,self.public,index,plan)
        self.assertEqual(read_index(self.public),{'players':{'1':'png'},'teams':{'5':'png'}})
        self.assertEqual((self.public/'players/provider-history/1.png').read_bytes(),png(b'\0\0\0'))
        self.assertEqual(len(build_plan(self.cache,rows,self.public)[2]),0)
    def test_changed_cache_does_not_write(self):
        row=self.candidate(1,png(b'\0\0\0'))
        index,counts,plan=build_plan(self.cache,[row],self.public)
        path_for(self.cache,row).write_bytes(png(b'\0\0\xff'))
        with self.assertRaises(Invalid):apply_plan(self.cache,self.public,index,plan)
        self.assertEqual(list(self.public.iterdir()),[])
    def test_existing_unindexed_never_overwritten(self):
        row=self.candidate(1,png(b'\0\0\0'))
        p=self.public/'players/provider-history/1.png';p.parent.mkdir(parents=True);p.write_bytes(b'original')
        with self.assertRaises(Invalid):build_plan(self.cache,[row],self.public)
        self.assertEqual(p.read_bytes(),b'original')
