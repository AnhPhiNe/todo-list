"""Chỉ dựng lại sáu nhân vật và tủ đồ, không nướng lại ánh sáng phòng. blender -b -P dung_nguoi.py -- <thư mục ra>"""
import ast, os
D = os.path.dirname(os.path.abspath(__file__)); cay = ast.parse(open(os.path.join(D, 'dung_canh.py'), encoding='utf8').read())
dau = next(i for i, n in enumerate(cay.body) if isinstance(n, ast.FunctionDef))
exec(compile(ast.Module(cay.body[:dau] + [n for n in cay.body[dau:] if isinstance(n, ast.FunctionDef)], []), 'dung_canh', 'exec'))
GOC = []
exec(open(os.path.join(D, 'thu.py'), encoding='utf8').read())
