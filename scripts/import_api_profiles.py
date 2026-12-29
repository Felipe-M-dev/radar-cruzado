"""Build read-only API-Football profile evidence from a local ZIP/directory.

No network, credentials, photos or editorial writes. Explicit name-reviewed
links remain candidates for display; the website checks birth conflicts again.
"""
import argparse
from datetime import date
import hashlib
import json
import re
from pathlib import Path
import zipfile

# Local canonical identity, exact full name returned by provider, status.
# The 2026 independent roster and birth references in sportingData were used
# for review. A different nationality alone does not invalidate a match.
LINKS = {
    11377: ("valencia-d","Diego Valencia","Diego Martín Valencia Morello","linked"),
    11411: ("melo","Darío Melo","Dario Esteban Melo Pulgar","linked"),
    11604: ("farias","Agustín Farías","Carlos Agustín Farías","linked"),
    11757: ("asta-buruaga","Tomás Asta-Buruaga","Tomás Pablo Asta-Buruaga Montoya","linked"),
    11764: ("ampuero","Branco Ampuero","Erwin Branco Ampuero Vera","linked"),
    11848: ("cerezo","Bernardo Cerezo","Bernardo Humberto Cerezo Rojas","linked"),
    13824: ("valencia","Jhojan Valencia","Jhojan Manuel Valencia Jiménez","linked"),
    143574: ("montes","Clemente Montes","Clemente José Montes Barroilhet","linked"),
    195804: ("canales","Alfred Canales","Alfred Jeafran Canales Céspedes","linked"),
    1982: ("medel","Gary Medel","Gary Alexis Medel Soto","linked"),
    201905: ("bernedo","Vicente Bernedo","Vicente Bernedo García Huidobro","linked"),
    309608: ("bernedo","Vicente Bernedo","Vicente Bernedo","linked"),
    2554: ("mena","Eugenio Mena","Eugenio Esteban Mena Reveco","linked"),
    2558: ("martinez","Jimmy Martínez","Jimmy Antonio Martínez Ruiz","linked"),
    362877: ("gonzalez-b","Bryan González","Bryan David González Guzmán","linked"),
    408865: ("corral","Diego Corral","Diego Corral Contreras","linked"),
    408941: ("rossel","Juan Francisco Rossel","Juan Francisco Rossel Corozo","linked"),
    414492: ("valdes","Francisco Valdés","Francisco Antonio Valdés Rios","linked"),
    414502: ("perez-i","Ignacio Pérez","Ignacio Andres Pérez Gutierrez","review"),
    458784: ("lhuillier","Nicolás L’Huillier","Nicolás Ignacio L'Huillier Wielandt","linked"),
    510060: ("gomez-m","Martín Gómez","Martín Alejandro Gómez","review"),
    511848: ("arancibia","Sebastián Arancibia","Sebastián Andrés Arancibia Flores","linked"),
    5675: ("giani","Justo Giani","Justo Giani","linked"),
    63937: ("garcia-basso","Agustín García Basso","Agustín Eugenio García Basso","linked"),
    6397: ("diaz-ji","Juan Ignacio Díaz","Juan Ignacio Díaz","linked"),
    6516: ("palavecino","Matías Palavecino","Matías Tomás Palavecino","review"),
    6529: ("zampedri","Fernando Zampedri","Fernando Matías Zampedri","linked"),
    6657: ("zuqui","Fernando Zuqui","Fernando Rubén Zuqui","linked"),
    7599: ("cuevas","Cristián Cuevas","Cristian Alejandro Cuevas Jara","linked"),
}
REVIEW_NOTES = {
    414502: "Año de nacimiento distinto al registro local; no se completa la ficha.",
    6516: "Mes de nacimiento distinto al registro local; no se completa la ficha.",
    510060: "Identidad insuficientemente contrastada con la nómina histórica; no se completa la ficha.",
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def text(value):
    require(value is None or isinstance(value, str), "Invalid string")
    return value.strip() or None if value is not None else None


def measurement(value, unit, low, high):
    if value is None:
        return None
    require(isinstance(value, (str,int)) and not isinstance(value,bool), "Invalid measurement")
    m = re.fullmatch(r"(\d+)\s*(?:"+unit+r")?", str(value).strip(), re.I)
    require(m is not None, "Invalid measurement unit")
    n=int(m.group(1))
    require(low <= n <= high, "Measurement out of range")
    return n


def parse_profile(filename, raw, checked_on):
    d=json.loads(raw)
    ident=int(Path(filename).stem)
    require(filename == str(ident)+".json" and ident>0,"Invalid filename")
    require(d["get"]=="players/profiles" and str(d["parameters"].get("player"))==str(ident),"Wrong endpoint or id")
    require(not d["errors"] and d["results"]==1 and d["paging"]=={"current":1,"total":1}
            and len(d["response"])==1,"Invalid or blocked profile")
    p=d["response"][0]["player"]
    require(type(p["id"]) is int and p["id"]==ident,"Profile id mismatch")
    first,last=text(p.get("firstname")),text(p.get("lastname"))
    name=" ".join(n for n in (first,last) if n) if first and last else text(p.get("name"))
    require(name is not None,"Missing name")
    birth=p.get("birth") or {}
    day=text(birth.get("date"))
    if day is not None:
        b=date.fromisoformat(day)
        require(b.isoformat()==day and b<=date.fromisoformat(checked_on) and b.year>=1900,"Invalid birth date")
    full=bool(first and last)
    candidate=LINKS.get(ident)
    link=None
    if candidate and full and name==candidate[2] and day:
        link={"localId":candidate[0],"localName":candidate[1],"status":candidate[3],
              "note":REVIEW_NOTES.get(ident)}
    return {"id":ident,"name":name,"fullName":full,"birthDate":day,
            "birthPlace":text(birth.get("place")),"birthCountry":text(birth.get("country")),
            "nationality":text(p.get("nationality")),
            "heightCm":measurement(p.get("height"),"cm",100,230),
            "weightKg":measurement(p.get("weight"),"kg",30,170),
            "link":link}


def load_files(path):
    if path.is_dir():
        return {f.name:f.read_bytes() for f in path.glob("*.json")}
    with zipfile.ZipFile(path) as z:
        names=z.namelist()
        require(len(names)==len(set(names)),"Duplicate archive members")
        return {n:z.read(n) for n in names if "/" not in n and n.endswith(".json")}


def build(raw, checked_on):
    require(date.fromisoformat(checked_on).isoformat()==checked_on and bool(raw),"Invalid input")
    records=[parse_profile(n,raw[n],checked_on) for n in sorted(raw,key=lambda x:int(Path(x).stem))]
    ids=[r["id"] for r in records]
    require(len(ids)==len(set(ids)),"Duplicate profile id")
    groups={}
    for r in records:
        if r["link"]:
            groups.setdefault(r["link"]["localId"],[]).append(r)
    for key,group in groups.items():
        if len(group)>1:
            # Only the two documented Bernedo IDs can share a canonical candidate.
            require(key=="bernedo" and {r["id"] for r in group}=={201905,309608}
                    and len({r["birthDate"] for r in group})==1 and all(r["link"]["status"]=="linked" for r in group),
                    "Ambiguous multiple external ids")
    return {"schemaVersion":1,"provider":"API-Football","source":"https://www.api-football.com/",
            "checkedOn":checked_on,"records":records,
            "inputHashes":{n:hashlib.sha256(raw[n]).hexdigest() for n in sorted(raw)}}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("--checked-on",required=True)
    parser.add_argument("--output",required=True,type=Path)
    args=parser.parse_args()
    data=build(load_files(args.source),args.checked_on)
    args.output.write_text("export const apiProfileData = "+json.dumps(data,ensure_ascii=False,indent=2)+";\n",encoding="utf-8")
    print("Records",len(data["records"]),"linked",sum(r["link"] is not None and r["link"]["status"]=="linked" for r in data["records"]),
          "review",sum(r["link"] is not None and r["link"]["status"]=="review" for r in data["records"]))


if __name__=="__main__":
    main()
