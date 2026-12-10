from django.test import SimpleTestCase

from books import services
from books.api import CustomerResource
from books.gstin import parse_gstin, validate_gstin_checksum


def make_gstin(state_code, pan='BAAAA0000A'):
    prefix = f'{state_code}{pan}1Z'
    alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    for check in alphabet:
        candidate = prefix + check
        if validate_gstin_checksum(candidate):
            return candidate
    raise AssertionError('Unable to construct test GSTIN')


class GSTINMappingTests(SimpleTestCase):
    def test_all_configured_state_codes_map_to_their_master(self):
        for state_code, state_name in services.GST_STATE_CODES.items():
            with self.subTest(state_code=state_code):
                mapping = services.map_gstin(make_gstin(state_code))
                self.assertEqual(mapping['state_code'], state_code)
                self.assertEqual(mapping['state'], state_name)
                self.assertEqual(mapping['pan'], 'BAAAA0000A')
                self.assertEqual(mapping['registration_status'], 'unverified')

    def test_normalizes_lowercase_and_whitespace(self):
        gstin = make_gstin('32')
        mapping = parse_gstin(f'  {gstin.lower()}  ', services.GST_STATE_CODES)
        self.assertEqual(mapping['gstin'], gstin)
        self.assertEqual(mapping['pan'], 'BAAAA0000A')

    def test_rejects_incomplete_unknown_state_bad_pan_and_checksum(self):
        valid = make_gstin('32')
        invalid_values = (
            valid[:-1],
            '32' + '1234500000' + '1Z0',
            make_gstin('98'),
            valid[:-1] + ('0' if valid[-1] != '0' else '1'),
        )
        for gstin in invalid_values:
            with self.subTest(gstin=gstin):
                with self.assertRaises(services.ApiError):
                    services.map_gstin(gstin)

    def test_party_api_derives_pan_and_registered_state_and_rejects_pan_conflict(self):
        gstin = make_gstin('29')
        clean = CustomerResource().clean({'name': 'Mapped Customer', 'gstin': gstin})
        self.assertEqual(clean['pan'], 'BAAAA0000A')
        self.assertEqual(clean['state'], 'Karnataka')
        with self.assertRaises(services.ApiError):
            CustomerResource().clean({
                'name': 'Conflicting Customer', 'gstin': gstin, 'pan': 'CCCCC1111C',
            })
