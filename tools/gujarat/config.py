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
}
RELEASE = '2026-12-16.0'
