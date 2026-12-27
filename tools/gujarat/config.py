"""The cities of the Gujarat game: centre, reach, and the real spot where the home village stands.
old: old town's centre and radius in metres (narrow plots, wooden fronts).
half: half the side (km) of the box whose buildings are built. village: latitude/longitude of the game's origin."""
CITIES = {
    # id: name, Gujarati, centre lat, lon, half box km, village (lat, lon)
    'surat':       dict(name='Surat', guj='સુરત', c=(21.1850, 72.8300), half=8.6, village=(21.1700, 72.9450), old=(21.1955, 72.821, 1300)),
    'vadodara':    dict(name='Vadodara', guj='વડોદરા', c=(22.3030, 73.1900), half=7.5, village=(22.3050, 73.2950), old=(22.3005, 73.206, 1200)),
    'rajkot':      dict(name='Rajkot', guj='રાજકોટ', c=(22.2920, 70.7900), half=7.0, village=(22.3000, 70.8900), old=(22.296, 70.8, 1000)),
    'gandhinagar': dict(name='Gandhinagar', guj='ગાંધીનગર', c=(23.2230, 72.6480), half=7.0, village=(23.2250, 72.7450), old=(23.214, 72.683, 350)),
    'bhavnagar':   dict(name='Bhavnagar', guj='ભાવનગર', c=(21.7630, 72.1400), half=5.5, village=(21.7450, 72.0550), old=(21.773, 72.148, 1000)),
    'jamnagar':    dict(name='Jamnagar', guj='જામનગર', c=(22.4680, 70.0650), half=5.5, village=(22.4600, 70.1500), old=(22.468, 70.072, 1000)),
    'junagadh':    dict(name='Junagadh', guj='જૂનાગઢ', c=(21.5220, 70.4680), half=5.0, village=(21.5150, 70.3800), old=(21.523, 70.463, 900)),
    'dwarka':      dict(name='Dwarka', guj='દ્વારકા', c=(22.2420, 68.9700), half=4.0, village=(22.2650, 69.0350), old=(22.238, 68.968, 700)),
    'somnath':     dict(name='Somnath', guj='સોમનાથ', c=(20.9020, 70.3850), half=5.0, village=(20.9500, 70.4350), old=(20.908, 70.367, 900)),
    'bhuj':        dict(name='Bhuj', guj='ભુજ', c=(23.2480, 69.6690), half=5.0, village=(23.2450, 69.7450), old=(23.253, 69.669, 900)),
    'anand':       dict(name='Anand', guj='આણંદ', c=(22.5560, 72.9450), half=5.5, village=(22.5600, 73.0250), old=(22.556, 72.956, 500)),
    # the towns below take their area names from their own map (auto.py)
    'bharuch': dict(name='Bharuch', guj='ભરૂચ', c=(21.705, 72.996), half=5.0, village=(21.73, 73.075), old=(21.696, 72.99, 800), auto=1),
    'navsari': dict(name='Navsari', guj='નવસારી', c=(20.948, 72.927), half=4.5, village=(20.96, 73.0), old=(20.95, 72.924, 700), auto=1),
    'valsad': dict(name='Valsad', guj='વલસાડ', c=(20.605, 72.933), half=4.0, village=(20.6, 73.005), old=(20.61, 72.925, 600), auto=1),
    'vapi': dict(name='Vapi', guj='વાપી', c=(20.375, 72.91), half=4.5, village=(20.39, 72.985), old=(20.372, 72.905, 500), auto=1),
    'nadiad': dict(name='Nadiad', guj='નડિયાદ', c=(22.693, 72.862), half=4.5, village=(22.7, 72.935), old=(22.694, 72.861, 800), auto=1),
    'mehsana': dict(name='Mehsana', guj='મહેસાણા', c=(23.598, 72.38), half=4.5, village=(23.595, 72.455), old=(23.603, 72.393, 700), auto=1),
    'palanpur': dict(name='Palanpur', guj='પાલનપુર', c=(24.172, 72.435), half=4.0, village=(24.17, 72.505), old=(24.173, 72.433, 700), auto=1),
    'morbi': dict(name='Morbi', guj='મોરબી', c=(22.817, 70.833), half=4.5, village=(22.81, 70.905), old=(22.818, 70.831, 700), auto=1),
    'porbandar': dict(name='Porbandar', guj='પોરબંદર', c=(21.642, 69.615), half=4.0, village=(21.67, 69.68), old=(21.64, 69.603, 800), auto=1),
    'surendranagar': dict(name='Surendranagar', guj='સુરેન્દ્રનગર', c=(22.72, 71.645), half=5.0, village=(22.73, 71.725), old=(22.706, 71.675, 800), auto=1),
    'godhra': dict(name='Godhra', guj='ગોધરા', c=(22.778, 73.615), half=4.0, village=(22.78, 73.69), old=(22.777, 73.614, 700), auto=1),
    'patan': dict(name='Patan', guj='પાટણ', c=(23.85, 72.12), half=4.0, village=(23.845, 72.195), old=(23.852, 72.124, 900), auto=1),
    'amreli': dict(name='Amreli', guj='અમરેલી', c=(21.603, 71.22), half=4.0, village=(21.6, 71.29), old=(21.604, 71.221, 600), auto=1),
    'botad': dict(name='Botad', guj='બોટાદ', c=(22.17, 71.667), half=4.0, village=(22.175, 71.735), old=(22.169, 71.666, 600), auto=1),
    'himmatnagar': dict(name='Himmatnagar', guj='હિંમતનગર', c=(23.598, 72.966), half=4.5, village=(23.6, 73.04), old=(23.599, 72.958, 600), auto=1),
    'dahod': dict(name='Dahod', guj='દાહોદ', c=(22.835, 74.256), half=4.0, village=(22.83, 74.328), old=(22.835, 74.257, 600), auto=1),
    'ektanagar': dict(name='Ekta Nagar', guj='એકતા નગર', c=(21.862, 73.712), half=3.5, village=(21.9, 73.748), old=(21.878, 73.727, 400), auto=1),
}
RELEASE = '2026-12-16.0'
