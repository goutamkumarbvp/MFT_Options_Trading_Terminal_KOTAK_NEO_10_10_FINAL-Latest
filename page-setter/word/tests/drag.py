"""drag.py x y file...  Drags files over the window at this place and lets them go there, as a person does from Explorer."""
import site, sys, struct, threading, time
site.addsitedir(r'C:\ps\env\Lib\site-packages')
import pythoncom, win32api, win32con
from win32com.server.util import wrap
from win32com.server.exception import COMException
x, y = int(sys.argv[1]), int(sys.argv[2]); files = sys.argv[3:]


class Files:
    _com_interfaces_ = [pythoncom.IID_IDataObject]; _public_methods_ = ['GetData', 'GetDataHere', 'QueryGetData', 'GetCanonicalFormatEtc', 'SetData', 'EnumFormatEtc', 'DAdvise', 'DUnadvise', 'EnumDAdvise']
    def GetData(s, f):
        s.QueryGetData(f); m = pythoncom.STGMEDIUM(); m.set(pythoncom.TYMED_HGLOBAL, struct.pack('<5I', 20, 0, 0, 0, 1) + '\0'.join([*files, '', '']).encode('utf-16le')); return m
    def QueryGetData(s, f):
        if f[0] != win32con.CF_HDROP or not f[4] & pythoncom.TYMED_HGLOBAL: raise COMException(hresult=-2147221404)
    def EnumFormatEtc(s, way): from win32com.server.util import NewEnum; return NewEnum([(win32con.CF_HDROP, None, 1, -1, pythoncom.TYMED_HGLOBAL)], iid=pythoncom.IID_IEnumFORMATETC)
    def GetDataHere(s, f): raise COMException(hresult=-2147467263)
    GetCanonicalFormatEtc = SetData = DAdvise = DUnadvise = EnumDAdvise = lambda s, *a: s.GetDataHere(a)


class Mouse:
    _com_interfaces_ = [pythoncom.IID_IDropSource]; _public_methods_ = ['QueryContinueDrag', 'GiveFeedback']
    def QueryContinueDrag(s, escape, keys): return 0x40100 if not keys & 1 else 0      # DRAGDROP_S_DROP
    def GiveFeedback(s, effect): return 0x40102


def move():
    for i in range(20): time.sleep(0.05); win32api.SetCursorPos((x, y + (i % 2)))
    win32api.mouse_event(4, 0, 0, 0, 0)
pythoncom.OleInitialize(); win32api.SetCursorPos((x, y - 30)); win32api.mouse_event(2, 0, 0, 0, 0); threading.Thread(target=move).start()
pythoncom.DoDragDrop(wrap(Files(), pythoncom.IID_IDataObject), wrap(Mouse(), pythoncom.IID_IDropSource), 1)
