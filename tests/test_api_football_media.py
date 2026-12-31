import base64
import struct
import sys
import tempfile
import unittest
import zlib
from pathlib import Path
from unittest.mock import patch
from email.message import Message

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from api_football_media import Cache, Invalid, Paused, inventory, png_info, image_info, request_image, fetch, summarize, gallery

def chunk(name,data):
    return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data))

PNG=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',1,1,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b'\0\xff\x00\x00'))+chunk(b'IEND',b'')

JPEG=base64.b64decode('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wgARCAAKAAwDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAVAQEBAAAAAAAAAAAAAAAAAAAFBv/aAAwDAQACEAMQAAABigy4/8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABBQIf/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQAGPwIf/8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABPyEf/9oADAMBAAIAAwAAABAH/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABPxAf/9k=')

def row(i,uc=False,state='pending-review'):
    return {'id':i,'names':['<Test>'],'uc':uc,'state':state,'candidate':'https://elsewhere.invalid/secret'}

def data(players):
    return {'schemaVersion':1,'provider':'API-Football','inventory':{'teams':[row(11)],'leagues':[row(12)],'players':players}}

class TestMedia(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.cache=Cache(Path(self.temp.name))
    def test_inventory(self):
        rows=inventory(data([row(1),row(2,True),row(3,state='local-reference')]))
        self.assertEqual([r['id'] for r in rows],[11,12,2,1,3])
        self.assertNotIn('candidate',rows[0])
        with self.assertRaises(Invalid): inventory(data([row(1),row(1)]))
        with self.assertRaises(Invalid): inventory(data([row(-1)]))
    def test_png(self):
        self.assertEqual(png_info(PNG),(1,1))
        for invalid in (b'html',PNG[:-1],PNG[:-1]+bytes([PNG[-1]^1]),PNG+b'x'):
            with self.assertRaises(Invalid): png_info(invalid)
    def test_resume_and_missing(self):
        rows=inventory(data([row(1),row(2,state='local-reference')]))
        calls=[]
        def get(r):
            calls.append(r['id'])
            return None if r['id']==12 else PNG
        self.assertEqual(fetch(self.cache,rows,2,2,get=get,sleep=lambda _:None),2)
        self.assertEqual(fetch(self.cache,rows,10,2,get=get,sleep=lambda _:None),1)
        self.assertEqual(fetch(self.cache,rows,10,2,get=get,sleep=lambda _:None),0)
        self.assertEqual(calls,[11,12,1])
        output=summarize(self.cache,rows)
        self.assertEqual([r['state'] for r in output],['downloaded-review','not-found','downloaded-review','local-reference'])
        self.assertIn('hash repetido',gallery(output))
        self.assertIn('&lt;Test&gt;',gallery(output))
        self.assertEqual(fetch(self.cache,rows,10,2,retry=True,get=lambda r:PNG,sleep=lambda _:None),1)
    def test_pause_and_invalid_keep_previous(self):
        rows=inventory(data([]))
        def get(r):
            if r['id']==12: raise Paused('429')
            return PNG
        with self.assertRaises(Paused): fetch(self.cache,rows,10,2,get=get,sleep=lambda _:None)
        self.assertEqual(fetch(self.cache,rows,10,2,get=lambda _:b'error',sleep=lambda _:None),1)
        self.assertEqual([r['state'] for r in summarize(self.cache,rows)],['downloaded-review','invalid-review'])
        self.assertEqual(fetch(self.cache,rows,10,2,get=lambda _:JPEG,sleep=lambda _:None),0)
        self.assertEqual(fetch(self.cache,rows,10,2,get=lambda _:JPEG,sleep=lambda _:None,retry_invalid=True),1)
        self.assertIn('leagues/12.jpg',gallery(summarize(self.cache,rows)))

    def test_real_jpeg_with_png_header(self):
        self.assertEqual(image_info(JPEG),('.jpg',12,10))
        for bad in (JPEG[:-1],JPEG+b'x',b'\xff\xd8\xff\xd9'):
            with self.assertRaises(Invalid): image_info(bad)
        r=inventory(data([]))[0]
        class Response:
            headers=Message()
            def read(self,n): return JPEG
            def __enter__(self): return self
            def __exit__(self,*args): pass
        res=Response()
        res.headers['Content-Type']='image/png'
        with patch('api_football_media.build_opener') as opener:
            opener.return_value.open.return_value=res
            self.assertEqual(request_image(r),JPEG)
            res.headers.replace_header('Content-Type','text/html')
            with self.assertRaises(Paused): request_image(r)

    def test_invalid_streak_pauses_without_touching_remaining_ids(self):
        rows=inventory(data([row(1),row(2),row(3)]))
        with self.assertRaises(Paused):
            fetch(self.cache,rows,10,2,get=lambda _:b'invalid',sleep=lambda _:None)
        self.assertEqual([r['state'] for r in summarize(self.cache,rows)],
                         ['invalid-review']*3+['pending']*2)
        self.assertEqual(fetch(self.cache,rows,10,2,get=lambda _:JPEG,sleep=lambda _:None),2)
        self.assertEqual(fetch(self.cache,rows,10,2,get=lambda _:PNG,sleep=lambda _:None,retry_invalid=True),3)
        self.assertEqual(len(list((self.cache.root/'media').rglob('*.jpg'))),2)
        self.assertEqual(len(list((self.cache.root/'media').rglob('*.png'))),3)
